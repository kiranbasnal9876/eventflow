import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { dbPool } from '../../config/db.js';
import { getKafkaProducer } from '../../config/kafka.js';
import { TOPICS, EVENT_TYPES, createDomainEvent } from '@eventflow/shared';

const BCRYPT_SALT_ROUNDS = 12;
const JWT_SECRET = process.env.JWT_SECRET || 'eventflow_dev_jwt_secret_key_99887766554433221100';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '24h';

export class AuthService {
  static signToken(user) {
    return jwt.sign(
      { id: user.id, email: user.email, role: user.role },
      JWT_SECRET,
      { expiresIn: JWT_EXPIRES_IN }
    );
  }

  static async publishUserEvent(eventType, entityId, payload) {
    try {
      const producer = await getKafkaProducer();
      const domainEvent = createDomainEvent({
        eventType,
        entityId: String(entityId),
        payload
      });

      await producer.send({
        topic: TOPICS.USER_EVENTS,
        messages: [
          {
            key: String(entityId),
            value: JSON.stringify(domainEvent),
            headers: { 'event-type': eventType }
          }
        ]
      });
    } catch (kafkaErr) {
      console.error('[@eventflow/api-service] Non-fatal Kafka event publish failure:', kafkaErr.message);
    }
  }

  static isDemoLoginEnabled() {
    return process.env.NODE_ENV !== 'production' && process.env.ENABLE_DEMO_LOGIN === 'true';
  }

  static getDemoAccountMap() {
    const map = {};

    if (process.env.DEMO_ADMIN_EMAIL && process.env.DEMO_ADMIN_PASSWORD) {
      map.admin = {
        role: 'admin',
        label: 'Demo Admin',
        name: process.env.DEMO_ADMIN_NAME || 'Alex Mercer',
        email: process.env.DEMO_ADMIN_EMAIL.trim().toLowerCase(),
        password: process.env.DEMO_ADMIN_PASSWORD
      };
    }

    if (process.env.DEMO_USER_EMAIL && process.env.DEMO_USER_PASSWORD) {
      map.user = {
        role: 'user',
        label: 'Demo Developer',
        name: process.env.DEMO_USER_NAME || 'Maya Lin',
        email: process.env.DEMO_USER_EMAIL.trim().toLowerCase(),
        password: process.env.DEMO_USER_PASSWORD
      };
    }

    return map;
  }

  /**
   * Returns available demo account metadata (never exposes passwords) when enabled
   */
  static getDemoAccounts() {
    if (!this.isDemoLoginEnabled()) {
      return { enabled: false, accounts: [] };
    }

    const map = this.getDemoAccountMap();
    const accounts = Object.values(map).map(({ role, label, name, email }) => ({
      role,
      label,
      name,
      email
    }));

    return { enabled: accounts.length > 0, accounts };
  }

  /**
   * Registers a new user, hashes password, generates JWT, and publishes domain event
   */
  static async register({ name, email, password, role = 'user' }) {
    const existing = await dbPool.query('SELECT id FROM users WHERE email = $1', [email]);
    if (existing.rows.length > 0) {
      const error = new Error('A user with this email address already exists');
      error.statusCode = 409;
      error.isOperational = true;
      throw error;
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_SALT_ROUNDS);

    const insertQuery = `
      INSERT INTO users (name, email, password_hash, role)
      VALUES ($1, $2, $3, $4)
      RETURNING id, name, email, role, created_at;
    `;
    const result = await dbPool.query(insertQuery, [name, email, passwordHash, role]);
    const user = result.rows[0];
    const token = this.signToken(user);

    await this.publishUserEvent(EVENT_TYPES.USER_REGISTERED, user.id, {
      userId: user.id,
      name: user.name,
      email: user.email,
      role: user.role
    });

    return { user, token };
  }

  /**
   * Authenticates user credentials and returns JWT
   */
  static async login({ email, password }) {
    const query = `
      SELECT id, name, email, password_hash, role, created_at
      FROM users
      WHERE email = $1;
    `;
    const result = await dbPool.query(query, [email]);
    if (result.rows.length === 0) {
      const error = new Error('Invalid email or password');
      error.statusCode = 401;
      error.isOperational = true;
      throw error;
    }

    const user = result.rows[0];
    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      const error = new Error('Invalid email or password');
      error.statusCode = 401;
      error.isOperational = true;
      throw error;
    }

    const token = this.signToken(user);

    await this.publishUserEvent(EVENT_TYPES.USER_LOGGED_IN, user.id, {
      userId: user.id,
      email: user.email
    });

    const sanitizedUser = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      created_at: user.created_at
    };

    return { user: sanitizedUser, token };
  }

  /**
   * Signs into a pre-configured development demo account without exposing passwords to clients
   */
  static async demoLogin(role) {
    if (!this.isDemoLoginEnabled()) {
      const error = new Error('Demo login is disabled in this environment');
      error.statusCode = 403;
      error.isOperational = true;
      throw error;
    }

    const config = this.getDemoAccountMap()[role];
    if (!config) {
      const error = new Error(`Demo account for role '${role}' is not configured`);
      error.statusCode = 404;
      error.isOperational = true;
      throw error;
    }

    const existing = await dbPool.query(
      'SELECT id, name, email, role, created_at FROM users WHERE email = $1;',
      [config.email]
    );

    let user;
    if (existing.rows.length > 0) {
      user = existing.rows[0];
    } else {
      const passwordHash = await bcrypt.hash(config.password, BCRYPT_SALT_ROUNDS);
      const inserted = await dbPool.query(
        `INSERT INTO users (name, email, password_hash, role)
         VALUES ($1, $2, $3, $4)
         RETURNING id, name, email, role, created_at;`,
        [config.name, config.email, passwordHash, config.role]
      );
      user = inserted.rows[0];

      await this.publishUserEvent(EVENT_TYPES.USER_REGISTERED, user.id, {
        userId: user.id,
        name: user.name,
        email: user.email,
        role: user.role
      });
    }

    const token = this.signToken(user);
    await this.publishUserEvent(EVENT_TYPES.USER_LOGGED_IN, user.id, {
      userId: user.id,
      email: user.email
    });

    return { user, token };
  }

  /**
   * Retrieves user profile by ID
   */
  static async getProfile(userId) {
    const query = `
      SELECT id, name, email, role, created_at, updated_at
      FROM users
      WHERE id = $1;
    `;
    const result = await dbPool.query(query, [userId]);
    if (result.rows.length === 0) {
      const error = new Error('User not found');
      error.statusCode = 404;
      error.isOperational = true;
      throw error;
    }
    return result.rows[0];
  }

  /**
   * Lists all users (sanitized) for task assignment selection
   */
  static async listUsers() {
    const query = `
      SELECT id, name, email, role, created_at
      FROM users
      ORDER BY name ASC;
    `;
    const result = await dbPool.query(query);
    return result.rows;
  }
}
