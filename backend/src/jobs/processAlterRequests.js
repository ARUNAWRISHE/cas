/**
 * Run Alter Request Processing
 * This script processes absent staff and creates alter requests
 * Run: node src/jobs/processAlterRequests.js
 */

import 'dotenv/config';
import { generateAlterRequests, cleanupStaleAlterRequests } from '../services/alterRequestService.js';

async function main() {
  console.log('Starting Alter Request Processing Job');
  console.log(`Date: ${new Date().toISOString()}`);

  try {
    const cleaned = await cleanupStaleAlterRequests();
    const result = await generateAlterRequests();

    console.log(`Cleaned stale requests: ${cleaned}`);
    console.log(`Alter requests inserted: ${result.inserted}`);
    console.log(`Alter requests auto-assigned: ${result.assigned}`);
    process.exit(0);
  } catch (error) {
    console.error('Job failed:', error.message);
    process.exit(1);
  }
}

main();
