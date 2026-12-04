import { config } from '../../config.js';
import { usersRepository as memoryRepository } from './users.repository.memory.js';
import { usersRepository as mysqlRepository } from './users.repository.mysql.js';

export const usersRepository =
  config.db.driver === 'memory' ? memoryRepository : mysqlRepository;
