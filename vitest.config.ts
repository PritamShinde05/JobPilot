import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    globals: false,
    include: ['tests/unit/**/*.test.{ts,tsx}'],
    testTimeout: 15000,
  },
});
