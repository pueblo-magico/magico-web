import * as migration_20261207_122419_first_installation from './20261207_122419_first_installation';
import * as staffEditorial from './20261207_140000_staff_editorial';

export const migrations = [
  {
    up: migration_20261207_122419_first_installation.up,
    down: migration_20261207_122419_first_installation.down,
    name: '20261207_122419_first_installation'
  },
  { ...staffEditorial, name: '20261207_140000_staff_editorial' },
];
