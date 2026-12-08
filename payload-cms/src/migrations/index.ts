import * as migration_20261207_122419_first_installation from './20261207_122419_first_installation';
import * as staffEditorial from './20261207_140000_staff_editorial';
import * as nativeBuilder from './20261208_100000_native_builder';

export const migrations = [
  {
    up: migration_20261207_122419_first_installation.up,
    down: migration_20261207_122419_first_installation.down,
    name: '20261207_122419_first_installation'
  },
  { ...staffEditorial, name: '20261207_140000_staff_editorial' },
  { ...nativeBuilder, name: '20261208_100000_native_builder' },
];
