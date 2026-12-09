import dotenv from 'dotenv';
import app from '../services/api-service/src/app.js';
import { dbPool } from '../services/api-service/src/config/db.js';
import { closeKafkaProducer } from '../services/api-service/src/config/kafka.js';

dotenv.config();

async function testAuth() {
  console.log('========================================================');
  console.log('      EventFlow Authentication & Security Test Suite    ');
  console.log('========================================================\n');

  const PORT = 5555;
  const server = app.listen(PORT);
  const baseUrl = `http://127.0.0.1:${PORT}/api/v1/auth`;

  let token = '';
  const testEmail = `mentor_${Date.now()}@eventflow.dev`;
  const testPassword = 'StrongPassword123!';

  try {
    // 1. Test Registration
    console.log(`▶ Test 1: Register New User (${testEmail})...`);
    const regRes = await fetch(`${baseUrl}/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Technical Mentor',
        email: testEmail,
        password: testPassword,
        role: 'admin'
      })
    });
    const regData = await regRes.json();

    if (regRes.status === 201 && regData.success && regData.data.token) {
      console.log('  ✔ User registered successfully (201 Created)');
      console.log(`  ✔ Returned User ID : ${regData.data.user.id}`);
      console.log(`  ✔ Assigned Role    : ${regData.data.user.role}`);
      console.log('  ✔ JWT Token issued successfully.');
      token = regData.data.token;
    } else {
      throw new Error(`Registration failed: ${JSON.stringify(regData)}`);
    }

    // 2. Test Duplicate Registration Prevention
    console.log('\n▶ Test 2: Reject Duplicate Email Registration...');
    const dupRes = await fetch(`${baseUrl}/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Imposter',
        email: testEmail,
        password: 'anyPassword'
      })
    });
    const dupData = await dupRes.json();

    if (dupRes.status === 409 && !dupData.success) {
      console.log('  ✔ Duplicate registration properly blocked (409 Conflict)');
      console.log(`  ✔ Error Message: "${dupData.error.message}"`);
    } else {
      throw new Error(`Duplicate check failed: expected 409, got ${dupRes.status}`);
    }

    // 3. Test Invalid Credentials Login
    console.log('\n▶ Test 3: Reject Wrong Password Login...');
    const wrongLoginRes = await fetch(`${baseUrl}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: testEmail,
        password: 'wrongPasswordHere'
      })
    });
    const wrongLoginData = await wrongLoginRes.json();

    if (wrongLoginRes.status === 401 && !wrongLoginData.success) {
      console.log('  ✔ Invalid credentials blocked (401 Unauthorized)');
    } else {
      throw new Error(`Failed to reject wrong password: got ${wrongLoginRes.status}`);
    }

    // 4. Test Valid Login
    console.log('\n▶ Test 4: Valid User Login...');
    const loginRes = await fetch(`${baseUrl}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: testEmail,
        password: testPassword
      })
    });
    const loginData = await loginRes.json();

    if (loginRes.status === 200 && loginData.success && loginData.data.token) {
      console.log('  ✔ Login successful (200 OK)');
      console.log(`  ✔ User authenticated: ${loginData.data.user.email}`);
    } else {
      throw new Error(`Login failed: ${JSON.stringify(loginData)}`);
    }

    // 5. Test Protected Route with JWT (/me)
    console.log('\n▶ Test 5: Access Protected Route (/me) with Bearer Token...');
    const meRes = await fetch(`${baseUrl}/me`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    const meData = await meRes.json();

    if (meRes.status === 200 && meData.success && meData.data.user.email === testEmail) {
      console.log('  ✔ Protected profile retrieved (200 OK)');
      console.log(`  ✔ Verified Profile: ${meData.data.user.name} (${meData.data.user.email})`);
    } else {
      throw new Error(`Protected route access failed: ${JSON.stringify(meData)}`);
    }

    // 6. Test Protected Route without Token
    console.log('\n▶ Test 6: Access Protected Route without Token...');
    const noTokenRes = await fetch(`${baseUrl}/me`);
    if (noTokenRes.status === 401) {
      console.log('  ✔ Access blocked without token (401 Unauthorized)');
    } else {
      throw new Error(`Expected 401 without token, got ${noTokenRes.status}`);
    }

    // 7. Test Demo Accounts Metadata Endpoint
    console.log('\n▶ Test 7: Fetch Demo Accounts Metadata (GET /demo-accounts)...');
    const demoAccRes = await fetch(`${baseUrl}/demo-accounts`);
    const demoAccData = await demoAccRes.json();
    if (
      demoAccRes.status === 200 &&
      demoAccData.success &&
      demoAccData.data.enabled &&
      demoAccData.data.accounts.length === 2
    ) {
      console.log(`  ✔ Demo accounts returned (${demoAccData.data.accounts.map((a) => a.email).join(', ')})`);
    } else {
      throw new Error(`Demo accounts check failed: ${JSON.stringify(demoAccData)}`);
    }

    // 8. Test One-Click Demo Login (POST /demo-login)
    console.log('\n▶ Test 8: Sign In via Demo Account Endpoint (POST /demo-login)...');
    const demoLoginRes = await fetch(`${baseUrl}/demo-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'admin' })
    });
    const demoLoginData = await demoLoginRes.json();
    if (
      demoLoginRes.status === 200 &&
      demoLoginData.success &&
      demoLoginData.data.token &&
      demoLoginData.data.user.role === 'admin'
    ) {
      console.log(`  ✔ Demo Admin logged in successfully: ${demoLoginData.data.user.email}`);
    } else {
      throw new Error(`Demo login failed: ${JSON.stringify(demoLoginData)}`);
    }

    console.log('\n========================================================');
    console.log('   🎉 RESULT: AUTHENTICATION SUITE FULLY VERIFIED       ');
    console.log('========================================================\n');
  } catch (error) {
    console.error('\n✖ Auth test suite failed:', error.message);
    process.exit(1);
  } finally {
    server.close();
    await closeKafkaProducer();
    await dbPool.end();
  }
}

testAuth();

