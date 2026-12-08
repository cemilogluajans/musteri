import { defineConfig } from 'vitest/config';

// Testler aynı test veri tabanını kullandığı için sırayla çalışır.
export default defineConfig({ test: { fileParallelism: false } });
