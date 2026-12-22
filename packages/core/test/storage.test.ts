import { MemoryStorage } from '../src';
import { runStorageContract } from '../src/testing/contract';

runStorageContract('MemoryStorage', async () => new MemoryStorage());
