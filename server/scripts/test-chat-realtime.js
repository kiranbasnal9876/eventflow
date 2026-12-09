import '@eventflow/shared';
import http from 'http';
import express from 'express';
import { io as ioClient } from 'socket.io-client';
import app from '../services/api-service/src/app.js';
import { dbPool } from '../services/api-service/src/config/db.js';
import { closeKafkaProducer } from '../services/api-service/src/config/kafka.js';
import { createKafkaClient, createRedisClient } from '../shared/index.js';
import { initializeSocketServer } from '../services/notification-service/src/socket/socketServer.js';
import { startNotificationConsumer } from '../services/notification-service/src/consumers/notification.consumer.js';

async function testChatRealtime() {
  console.log('========================================================');
  console.log('   EventFlow Real-Time Bidirectional Chat Socket Test   ');
  console.log('========================================================\n');

  const API_PORT = 5580;
  const SOCKET_PORT = 5581;
  const apiServer = app.listen(API_PORT);
  const socketApp = express();
  const socketHttpServer = http.createServer(socketApp);

  const redis = await createRedisClient();
  const ioServer = initializeSocketServer(socketHttpServer, redis, dbPool);
  await new Promise((resolve) => socketHttpServer.listen(SOCKET_PORT, resolve));

  const kafka = createKafkaClient('chat-realtime-tester');
  const testGroupId = `chat-realtime-test-group-${Date.now()}`;
  const consumerHandle = await startNotificationConsumer(kafka, ioServer, testGroupId);
  console.log('⏳ Waiting 4 seconds for Kafka consumer group rebalance...');
  await new Promise((r) => setTimeout(r, 4000));

  const baseUrl = `http://127.0.0.1:${API_PORT}/api/v1`;
  const ts = Date.now();
  let adminSocket;
  let userSocket;
  let exitCode = 0;

  try {
    // 1. Register Admin & User
    const regAdmin = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Realtime Admin',
        email: `rt_admin_${ts}@eventflow.dev`,
        password: 'Password123!',
        role: 'admin'
      })
    }).then((r) => r.json());

    const regUser = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Realtime User',
        email: `rt_user_${ts}@eventflow.dev`,
        password: 'Password123!',
        role: 'user'
      })
    }).then((r) => r.json());

    const admin = regAdmin.data;
    const user = regUser.data;

    // 2. Connect both WebSocket clients
    adminSocket = ioClient(`http://127.0.0.1:${SOCKET_PORT}`, {
      auth: { token: admin.token },
      transports: ['websocket']
    });
    userSocket = ioClient(`http://127.0.0.1:${SOCKET_PORT}`, {
      auth: { token: user.token },
      transports: ['websocket']
    });

    await Promise.all([
      new Promise((res, rej) => {
        adminSocket.on('connect', res);
        adminSocket.on('connect_error', rej);
      }),
      new Promise((res, rej) => {
        userSocket.on('connect', res);
        userSocket.on('connect_error', rej);
      })
    ]);
    console.log(`✔ Both Admin & User WebSockets connected`);

    // 3. Admin creates group with User -> User receives group notification + chat:group_updated
    const userGroupEventPromise = new Promise((res, rej) => {
      const t = setTimeout(() => rej(new Error('Timeout waiting for chat:group_updated')), 10000);
      userSocket.on('chat:group_updated', (data) => {
        clearTimeout(t);
        res(data);
      });
    });

    const groupRes = await fetch(`${baseUrl}/chat/conversations/group`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admin.token}` },
      body: JSON.stringify({
        name: `Live Group ${ts}`,
        member_ids: [user.user.id]
      })
    }).then((r) => r.json());

    const groupId = groupRes.data.conversation.id;
    const groupEvt = await userGroupEventPromise;
    console.log(`✔ User received real-time GROUP_CREATED event for "${groupEvt.name}" (#${groupId})`);

    // 4. Both join conversation room and test typing indicator
    adminSocket.emit('chat:join', groupId);
    userSocket.emit('chat:join', groupId);
    await new Promise((r) => setTimeout(r, 300));

    const typingPromise = new Promise((res, rej) => {
      const t = setTimeout(() => rej(new Error('Timeout waiting for chat:typing')), 5000);
      adminSocket.on('chat:typing', (evt) => {
        clearTimeout(t);
        res(evt);
      });
    });
    userSocket.emit('chat:typing', {
      conversationId: groupId,
      userName: user.user.name,
      isTyping: true
    });
    const typingEvt = await typingPromise;
    console.log(`✔ Admin received live typing indicator from ${typingEvt.userName}`);

    // 5. Bidirectional real-time message delivery via Kafka chat-events -> Socket.IO
    const adminMsgPromise = new Promise((res, rej) => {
      const t = setTimeout(() => rej(new Error('Timeout waiting for User -> Admin chat:message')), 10000);
      const handler = (evt) => {
        if (evt.message?.content === 'Ping from User to Admin!') {
          adminSocket.off('chat:message', handler);
          clearTimeout(t);
          res(evt);
        }
      };
      adminSocket.on('chat:message', handler);
    });

    await fetch(`${baseUrl}/chat/conversations/${groupId}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${user.token}` },
      body: JSON.stringify({ content: 'Ping from User to Admin!' })
    });
    const msgToAdmin = await adminMsgPromise;
    console.log(`✔ Admin received real-time chat:message: "${msgToAdmin.message.content}"`);

    const userMsgPromise = new Promise((res, rej) => {
      const t = setTimeout(() => rej(new Error('Timeout waiting for Admin -> User chat:message')), 10000);
      const handler = (evt) => {
        if (evt.message?.content === 'Pong from Admin to User!') {
          userSocket.off('chat:message', handler);
          clearTimeout(t);
          res(evt);
        }
      };
      userSocket.on('chat:message', handler);
    });

    await fetch(`${baseUrl}/chat/conversations/${groupId}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admin.token}` },
      body: JSON.stringify({ content: 'Pong from Admin to User!' })
    });
    const msgToUser = await userMsgPromise;
    console.log(`✔ User received real-time chat:message: "${msgToUser.message.content}"`);

    console.log('\n========================================================');
    console.log('   🎉 RESULT: REAL-TIME BIDIRECTIONAL CHAT VERIFIED    ');
    console.log('========================================================\n');
  } catch (err) {
    console.error('\n✖ Real-time chat test failed:', err.message);
    exitCode = 1;
  } finally {
    if (adminSocket) adminSocket.disconnect();
    if (userSocket) userSocket.disconnect();
    await consumerHandle.stop();
    await closeKafkaProducer();
    await redis.quit();
    await dbPool.end();
    apiServer.close();
    socketHttpServer.close();
    process.exit(exitCode);
  }
}

testChatRealtime();
