// drawn on a 24 grid from things in the app: the season ruler, the elbe bend, a table
// mountain, an oak leaf.
const PATHS = {
  week: 'M3 8H21M3 8V13M7.5 8V11M12 8V13M16.5 8V11M21 8V13M9.7 4V19',
  map: 'M2.5 8.5H8.5C12.5 8.5 11.5 12.5 9 13.500C6 15 7.5 19 11 18C15 17 17 19.5 21.5 20.500M14.5 11L16 6.500H20L21.5 11Z',
  places:
    'M2.5 19.500C5 18.5 6.5 16 6.5 13V7H10V5H15V7H17.500V13C17.5 16 19 18.5 21.5 19.500ZM10.5 10.500V14.500M14 10V15',
  trees:
    'M12 21.500V7M12 3C13.8 3.6 14.6 5 14.2 6.600C16.4 6.5 17.4 8.3 16.2 10C18.4 10.6 18.6 13 16.8 14C17.6 16 15.6 17.8 12 17.600C8.4 17.8 6.4 16 7.2 14C5.4 13 5.6 10.6 7.8 10C6.6 8.3 7.6 6.5 9.8 6.600C9.4 5 10.2 3.6 12 3Z',
  more: 'M5 12H5.01M12 12H12.01M19 12H19.01M5 11.5V12.5M12 11.5V12.5M19 11.5V12.5',
  left: 'M15 5L8 12L15 19',
  right: 'M9 5L16 12L9 19',
  out: 'M7 17L17 7M9 7H17V15',
};

export type IconName = keyof typeof PATHS;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

const LEAF =
  'M32 6C50 16 57 28 55 38C53 49 42 53 32 47C22 53 11 49 9 38C7 28 14 16 32 6ZM32 18V60M32 31L42 24M32 31L22 24M32 42L46 33M32 42L18 33';
const MIST = 'M57 32A25 25 0 1 1 7 32A25 25 0 1 1 57 32ZM14 25H42M22 33H50M14 41H38';

export function Logo({ name }: { name: 'dresdenatur' | 'mist' }) {
  return (
    <>
      <svg
        viewBox="0 0 64 64"
        fill="none"
        stroke="currentColor"
        stroke-width="5.2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d={name === 'mist' ? MIST : LEAF} />
      </svg>
      {name}
    </>
  );
}
