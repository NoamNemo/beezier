import { describe, test } from 'vitest';
import { check, photo, scan } from './pages';

describe('template pages in difficult conditions', () => {
  test('phone photo: perspective, shadow and noise', () => check(0, photo, 0.86, 0.91));
  test('black-and-white scan', () => check(0, { ...scan(2456, 3283), bilevel: true }, 0.86, 0.91));
  test('small, dim photo', () => check(0, { ...photo, width: 1200, height: 1600, corners: photo.corners.map((p) => ({ x: p.x / 2, y: p.y / 2 })), shadow: 0.6 }, 0.88, 0.93));
});
