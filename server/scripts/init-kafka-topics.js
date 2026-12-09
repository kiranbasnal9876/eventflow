import { TOPICS, createKafkaClient, createKafkaAdmin } from '../shared/index.js';
import dotenv from 'dotenv';

dotenv.config();

// Standard topic configurations: 3 partitions for horizontal consumer scaling
const REQUIRED_TOPICS = [
  {
    topic: TOPICS.TASK_EVENTS,
    numPartitions: 3,
    replicationFactor: 1,
    configEntries: [{ name: 'cleanup.policy', value: 'delete' }]
  },
  {
    topic: TOPICS.USER_EVENTS,
    numPartitions: 3,
    replicationFactor: 1,
    configEntries: [{ name: 'cleanup.policy', value: 'delete' }]
  },
  {
    topic: TOPICS.NOTIFICATION_EVENTS,
    numPartitions: 3,
    replicationFactor: 1,
    configEntries: [{ name: 'cleanup.policy', value: 'delete' }]
  },
  {
    topic: TOPICS.ACTIVITY_EVENTS,
    numPartitions: 3,
    replicationFactor: 1,
    configEntries: [{ name: 'cleanup.policy', value: 'delete' }]
  },
  {
    topic: TOPICS.CHAT_EVENTS,
    numPartitions: 3,
    replicationFactor: 1,
    configEntries: [{ name: 'cleanup.policy', value: 'delete' }]
  },
  {
    topic: TOPICS.DEAD_LETTER,
    numPartitions: 3,
    replicationFactor: 1,
    configEntries: [{ name: 'cleanup.policy', value: 'delete' }]
  }
];

async function initializeTopics() {
 

  const kafka = createKafkaClient('eventflow-topic-provisioner');
  let admin;

  try {
    console.log(`▶ Connecting to Kafka Broker at ${process.env.KAFKA_BROKER || '127.0.0.1:9092'}...`);
    admin = await createKafkaAdmin(kafka);
    console.log('✔ Connected to Kafka Admin.\n');

    const existingTopics = await admin.listTopics();
    console.log(`Current topics in broker (${existingTopics.length}):`, existingTopics);

    const topicsToCreate = REQUIRED_TOPICS.filter(
      (t) => !existingTopics.includes(t.topic)
    );

    if (topicsToCreate.length === 0) {
      console.log('✔ All required EventFlow topics already exist!');
    } else {
      console.log(`\n▶ Creating ${topicsToCreate.length} missing topic(s)...`);
      const created = await admin.createTopics({
        topics: topicsToCreate,
        waitForLeaders: true
      });
      
      if (created) {
        console.log('✔ Successfully created topics:');
        topicsToCreate.forEach((t) => {
          console.log(`  - [${t.topic}] with ${t.numPartitions} partitions`);
        });
      }
    }

    // Inspect metadata of all EventFlow topics
    const metadata = await admin.fetchTopicMetadata({
      topics: Object.values(TOPICS)
    });

    console.log('\n--- Verified Topic Partition Topologies ---');
    metadata.topics.forEach((meta) => {
      console.log(`Topic: ${meta.name.padEnd(22)} | Partitions: ${meta.partitions.length}`);
    });

    console.log('\n========================================================');
    console.log('   🎉 TOPIC PROVISIONING COMPLETE                       ');
    console.log('========================================================\n');
  } catch (error) {
    console.error('\n✖ Failed to provision Kafka topics:', error.message);
    console.error('\nEnsure the Kafka Docker container is running:');
    console.error('  cd /var/www/html/EventFlow/infrastructure/docker && docker compose up -d');
    process.exit(1);
  } finally {
    if (admin) {
      await admin.disconnect();
    }
  }
}

initializeTopics();

