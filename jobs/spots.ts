// Only the "where recorded" squares, without the season calibration (npm run job:spots).
import { loadBundle } from '../scripts/build-data';
import { writeJSON } from './common';
import { fetchSpots } from './inat-spots';

writeJSON('inat-spots.json', await fetchSpots(loadBundle()));
