import dotenv from 'dotenv';
import app from '../services/api-service/src/app.js';
import { dbPool } from '../services/api-service/src/config/db.js';
import { closeKafkaProducer } from '../services/api-service/src/config/kafka.js';

dotenv.config();

async function testTaskLifecycle() {
  console.log('========================================================');
  console.log('         EventFlow Task CRUD & Lifecycle Test Suite     ');
  console.log('========================================================\n');

  const PORT = 5566;
  const server = app.listen(PORT);
  const baseUrl = `http://127.0.0.1:${PORT}/api/v1`;

  let tokenA = '';
  let userAId = null;
  let tokenB = '';
  let userBId = null;
  let createdTaskId = null;

  try {
    // 1. Setup Test Users
    console.log('▶ Setting up test users (User A & User B)...');
    const uAEmail = `task_creator_${Date.now()}@eventflow.dev`;
    const regARes = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Task Manager A',
        email: uAEmail,
        password: 'Password123!',
        role: 'manager'
      })
    });
    const regAData = await regARes.json();
    tokenA = regAData.data.token;
    userAId = regAData.data.user.id;

    const uBEmail = `task_assignee_${Date.now()}@eventflow.dev`;
    const regBRes = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Developer B',
        email: uBEmail,
        password: 'Password123!',
        role: 'user'
      })
    });
    const regBData = await regBRes.json();
    tokenB = regBData.data.token;
    userBId = regBData.data.user.id;
    console.log(`  ✔ User A ID: ${userAId}, User B ID: ${userBId}\n`);

    // 2. Test Create Task (POST /tasks)
    console.log('▶ Test 1: Create Task with Priority and Status (POST /tasks)...');
    const createRes = await fetch(`${baseUrl}/tasks`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`
      },
      body: JSON.stringify({
        title: 'Implement Kafka Consumer Groups',
        description: 'Set up horizontally scalable consumer workers for notification dispatching',
        priority: 'high',
        status: 'pending',
        due_date: new Date(Date.now() + 86400000 * 3).toISOString()
      })
    });
    const createData = await createRes.json();

    if (createRes.status === 201 && createData.success && createData.data.task.id) {
      createdTaskId = createData.data.task.id;
      console.log('  ✔ Task created successfully (201 Created)');
      console.log(`  ✔ Task ID       : ${createdTaskId}`);
      console.log(`  ✔ Initial Status: ${createData.data.task.status}`);
      console.log(`  ✔ Priority      : ${createData.data.task.priority}`);
    } else {
      throw new Error(`Task creation failed: ${JSON.stringify(createData)}`);
    }

    // 3. Test List Tasks with Filters (GET /tasks?status=pending&priority=high)
    console.log('\n▶ Test 2: List Tasks with Status & Priority Filters (GET /tasks)...');
    const listRes = await fetch(`${baseUrl}/tasks?status=pending&priority=high&page=1&limit=5`, {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    const listData = await listRes.json();

    if (listRes.status === 200 && listData.success && listData.data.tasks.length > 0) {
      console.log(`  ✔ Tasks queried successfully (${listData.data.tasks.length} task returned)`);
      console.log(`  ✔ Total Count   : ${listData.data.pagination.total}`);
      console.log(`  ✔ Creator Name  : ${listData.data.tasks[0].creator.name}`);
    } else {
      throw new Error(`List tasks failed: ${JSON.stringify(listData)}`);
    }

    // 4. Test Get Task Details by ID (GET /tasks/:id)
    console.log(`\n▶ Test 3: Get Task Details by ID (GET /tasks/${createdTaskId})...`);
    const getRes = await fetch(`${baseUrl}/tasks/${createdTaskId}`, {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    const getData = await getRes.json();

    if (getRes.status === 200 && getData.success && getData.data.task.activities.length > 0) {
      console.log('  ✔ Task details retrieved successfully');
      console.log(`  ✔ Activity Count: ${getData.data.task.activities.length}`);
      console.log(`  ✔ Latest Action : ${getData.data.task.activities[0].action}`);
    } else {
      throw new Error(`Get task by id failed: ${JSON.stringify(getData)}`);
    }

    // 5. Test Update Task Status (PUT /tasks/:id)
    console.log(`\n▶ Test 4: Update Task Status to 'in_progress' (PUT /tasks/${createdTaskId})...`);
    const updateRes = await fetch(`${baseUrl}/tasks/${createdTaskId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`
      },
      body: JSON.stringify({
        status: 'in_progress'
      })
    });
    const updateData = await updateRes.json();

    if (updateRes.status === 200 && updateData.success && updateData.data.task.status === 'in_progress') {
      console.log('  ✔ Task status updated to "in_progress" (200 OK)');
    } else {
      throw new Error(`Update task failed: ${JSON.stringify(updateData)}`);
    }

    // 6. Test Assign Task to User B (POST /tasks/:id/assign)
    console.log(`\n▶ Test 5: Assign Task to User B (POST /tasks/${createdTaskId}/assign)...`);
    const assignRes = await fetch(`${baseUrl}/tasks/${createdTaskId}/assign`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`
      },
      body: JSON.stringify({
        user_ids: [parseInt(userBId, 10)]
      })
    });
    const assignData = await assignRes.json();

    if (assignRes.status === 200 && assignData.success && assignData.data.task.assignees.length > 0) {
      console.log('  ✔ Task assigned to User B successfully (200 OK)');
      console.log(`  ✔ Assigned User: ${assignData.data.task.assignees[0].name} (${assignData.data.task.assignees[0].email})`);
    } else {
      throw new Error(`Assign task failed: ${JSON.stringify(assignData)}`);
    }

    // 7. Test Validation Rejection on Invalid Status
    console.log('\n▶ Test 6: Reject Invalid Status Value (Zod Validation)...');
    const invalidRes = await fetch(`${baseUrl}/tasks/${createdTaskId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`
      },
      body: JSON.stringify({
        status: 'invalid_status_xyz'
      })
    });
    const invalidData = await invalidRes.json();

    if (invalidRes.status === 400 && !invalidData.success) {
      console.log('  ✔ Invalid status rejected (400 Bad Request)');
      console.log(`  ✔ Validation Error: ${JSON.stringify(invalidData.error.details)}`);
    } else {
      throw new Error(`Expected 400 for invalid status, got ${invalidRes.status}`);
    }

    // 8. Test Delete Task (DELETE /tasks/:id)
    console.log(`\n▶ Test 7: Delete Task (DELETE /tasks/${createdTaskId})...`);
    const delRes = await fetch(`${baseUrl}/tasks/${createdTaskId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    const delData = await delRes.json();

    if (delRes.status === 200 && delData.success) {
      console.log('  ✔ Task deleted successfully (200 OK)');
    } else {
      throw new Error(`Delete task failed: ${JSON.stringify(delData)}`);
    }

    // 9. Verify 404 on deleted task
    console.log('\n▶ Test 8: Verify 404 on Deleted Task...');
    const verifyDelRes = await fetch(`${baseUrl}/tasks/${createdTaskId}`, {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    if (verifyDelRes.status === 404) {
      console.log('  ✔ Deleted task properly returns 404 Not Found');
    } else {
      throw new Error(`Expected 404, got ${verifyDelRes.status}`);
    }

    console.log('\n========================================================');
    console.log('   🎉 RESULT: TASK CRUD LIFECYCLE FULLY VERIFIED        ');
    console.log('========================================================\n');
  } catch (error) {
    console.error('\n✖ Task CRUD test failed:', error.message);
    process.exit(1);
  } finally {
    server.close();
    await closeKafkaProducer();
    await dbPool.end();
  }
}

testTaskLifecycle();

