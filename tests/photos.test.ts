import 'fake-indexeddb/auto';
import { expect, test } from 'vitest';
import { fit, photosOf, removePhotosOf, storePhoto } from '../src/store/photos';

test('photos shrink to 1600 px and never grow', () => {
  expect(fit(4032, 3024)).toEqual([1600, 1200]);
  expect(fit(3024, 4032)).toEqual([1200, 1600]);
  expect(fit(800, 600)).toEqual([800, 600]);
  expect(fit(9000, 2)).toEqual([1600, 1]);
});

test('photos belong to one check and go with it', async () => {
  const blob = new Blob(['x'], { type: 'image/jpeg' });
  await storePhoto('check_a', blob);
  await storePhoto('check_a', blob);
  await storePhoto('check_b', blob);
  expect(await photosOf('check_a')).toHaveLength(2);
  await removePhotosOf('check_a');
  expect(await photosOf('check_a')).toHaveLength(0);
  expect(await photosOf('check_b')).toHaveLength(1);
});
