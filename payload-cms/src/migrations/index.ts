import * as migration_20261207_122419_first_installation from './20261207_122419_first_installation';

export const migrations = [
  {
    up: migration_20261207_122419_first_installation.up,
    down: migration_20261207_122419_first_installation.down,
    name: '20261207_122419_first_installation'
  },
];
