import { config } from '../../config.js';
import { meetRepository as memoryRepository } from './meet.repository.memory.js';
import { meetRepository as mysqlRepository } from './meet.repository.mysql.js';

export const meetRepository =
  config.db.driver === 'memory' ? memoryRepository : mysqlRepository;
