import '@eventflow/shared';
import app from '../services/api-service/src/app.js';
import { dbPool } from '../services/api-service/src/config/db.js';
import { closeKafkaProducer } from '../services/api-service/src/config/kafka.js';

async function testChatApi() {
  console.log('========================================================');
  console.log('   EventFlow Bidirectional Chat & Admin Group Test Suite ');
  console.log('========================================================\n');

  const PORT = 5578;
  const server = app.listen(PORT);
  const baseUrl = `http://127.0.0.1:${PORT}/api/v1`;
  const ts = Date.now();

  async function registerUser(name, email, role) {
    const res = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, password: 'Password123!', role })
    });
    const data = await res.json();
    if (res.status !== 201) throw new Error(`Register failed: ${JSON.stringify(data)}`);
    return data.data;
  }

  try {
    console.log('▶ Setting up Admin, User A, and User B...');
    const admin = await registerUser('Chat Admin', `chat_admin_${ts}@eventflow.dev`, 'admin');
    const userA = await registerUser('Chat User A', `chat_user_a_${ts}@eventflow.dev`, 'user');
    const userB = await registerUser('Chat User B', `chat_user_b_${ts}@eventflow.dev`, 'user');
    console.log(`  ✔ Admin ID: ${admin.user.id}, User A ID: ${userA.user.id}, User B ID: ${userB.user.id}\n`);

    // 1. User A initiates DM with Admin; Admin opens DM with User A -> same thread
    console.log('▶ Test 1: Bidirectional Direct Message Thread Creation (Idempotent)...');
    const dm1Res = await fetch(`${baseUrl}/chat/conversations/direct`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userA.token}` },
      body: JSON.stringify({ target_user_id: admin.user.id })
    });
    const dm1Data = await dm1Res.json();

    const dm2Res = await fetch(`${baseUrl}/chat/conversations/direct`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admin.token}` },
      body: JSON.stringify({ target_user_id: userA.user.id })
    });
    const dm2Data = await dm2Res.json();

    if (dm1Data.data.conversation.id !== dm2Data.data.conversation.id) {
      throw new Error('Expected canonical DM conversation ID to match from both sides!');
    }
    const dmId = dm1Data.data.conversation.id;
    console.log(`  ✔ Canonical DM thread verified (#${dmId})\n`);

    // 2. Both-way DM messages & unread count verification
    console.log('▶ Test 2: Two-Way DM Messaging (User A <-> Admin)...');
    await fetch(`${baseUrl}/chat/conversations/${dmId}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userA.token}` },
      body: JSON.stringify({ content: 'Hello Admin, I have a question on task priorities.' })
    });

    const adminListRes = await fetch(`${baseUrl}/chat/conversations`, {
      headers: { Authorization: `Bearer ${admin.token}` }
    });
    const adminListData = await adminListRes.json();
    const adminDmView = adminListData.data.conversations.find((c) => c.id === dmId);
    if (!adminDmView || adminDmView.unread_count !== 1) {
      throw new Error(`Expected Admin unread_count = 1, got ${adminDmView?.unread_count}`);
    }
    console.log('  ✔ User A -> Admin message delivered (Admin unread_count: 1)');

    // Admin replies
    await fetch(`${baseUrl}/chat/conversations/${dmId}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admin.token}` },
      body: JSON.stringify({ content: 'Hi User A! Sure, let us review them together.' })
    });

    const msgListRes = await fetch(`${baseUrl}/chat/conversations/${dmId}/messages`, {
      headers: { Authorization: `Bearer ${userA.token}` }
    });
    const msgListData = await msgListRes.json();
    if (msgListData.data.messages.length !== 2) {
      throw new Error(`Expected 2 DM messages, got ${msgListData.data.messages.length}`);
    }
    console.log('  ✔ Admin -> User A reply verified (2 chronological messages)\n');

    // 3. Regular user cannot create group
    console.log('▶ Test 3: Enforce Admin-Only Group Creation (403 Forbidden for User)...');
    const forbiddenGroupRes = await fetch(`${baseUrl}/chat/conversations/group`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userA.token}` },
      body: JSON.stringify({ name: 'Unauthorized Group', member_ids: [admin.user.id] })
    });
    if (forbiddenGroupRes.status !== 403) {
      throw new Error(`Expected 403 for non-admin group creation, got ${forbiddenGroupRes.status}`);
    }
    console.log('  ✔ Non-admin group creation properly blocked (403 Forbidden)\n');

    // 4. Admin creates group with User A
    console.log('▶ Test 4: Admin Creates Communication Group with User A...');
    const groupRes = await fetch(`${baseUrl}/chat/conversations/group`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admin.token}` },
      body: JSON.stringify({
        name: 'Release Ops Squad',
        description: 'Coordinate Kafka and deployment tasks',
        member_ids: [userA.user.id]
      })
    });
    const groupData = await groupRes.json();
    if (groupRes.status !== 201 || groupData.data.conversation.type !== 'group') {
      throw new Error(`Group creation failed: ${JSON.stringify(groupData)}`);
    }
    const groupId = groupData.data.conversation.id;
    console.log(`  ✔ Group "${groupData.data.conversation.name}" created (#${groupId})\n`);

    // 5. Bidirectional group messaging
    console.log('▶ Test 5: Two-Way Group Messaging (User A <-> Admin)...');
    await fetch(`${baseUrl}/chat/conversations/${groupId}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userA.token}` },
      body: JSON.stringify({ content: 'Deploy pipeline looks green from my side!' })
    });
    await fetch(`${baseUrl}/chat/conversations/${groupId}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admin.token}` },
      body: JSON.stringify({ content: 'Great, adding User B to this group now.' })
    });

    // 6. Non-member blocked, Admin adds User B, then Admin removes User B
    console.log('▶ Test 6: Group Membership Isolation, Admin Add & Remove...');
    const blockedRead = await fetch(`${baseUrl}/chat/conversations/${groupId}/messages`, {
      headers: { Authorization: `Bearer ${userB.token}` }
    });
    if (blockedRead.status !== 403) {
      throw new Error(`Expected 403 for non-member read, got ${blockedRead.status}`);
    }
    console.log('  ✔ Non-member User B blocked from reading group (403 Forbidden)');

    const addRes = await fetch(`${baseUrl}/chat/conversations/${groupId}/members`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admin.token}` },
      body: JSON.stringify({ user_ids: [userB.user.id] })
    });
    if (addRes.status !== 200) throw new Error('Admin failed to add User B');

    const userBRead = await fetch(`${baseUrl}/chat/conversations/${groupId}/messages`, {
      headers: { Authorization: `Bearer ${userB.token}` }
    });
    if (userBRead.status !== 200) throw new Error('Added User B could not read group messages');
    console.log('  ✔ Admin added User B -> User B can read & communicate in group');

    const remRes = await fetch(`${baseUrl}/chat/conversations/${groupId}/members/${userB.user.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${admin.token}` }
    });
    if (remRes.status !== 200) throw new Error('Admin failed to remove User B');

    const blockedAfterRemove = await fetch(`${baseUrl}/chat/conversations/${groupId}/messages`, {
      headers: { Authorization: `Bearer ${userB.token}` }
    });
    if (blockedAfterRemove.status !== 403) {
      throw new Error(`Expected 403 after removal, got ${blockedAfterRemove.status}`);
    }
    console.log('  ✔ Admin removed User B -> User B access revoked (403 Forbidden)\n');

    console.log('========================================================');
    console.log('   🎉 RESULT: CHAT & GROUP REST API SUITE VERIFIED       ');
    console.log('========================================================\n');
  } catch (err) {
    console.error('\n✖ Chat API test failed:', err.message);
    process.exit(1);
  } finally {
    server.close();
    await closeKafkaProducer();
    await dbPool.end();
  }
}

testChatApi();

