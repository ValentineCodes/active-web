import type { faHandshake } from '@fortawesome/free-regular-svg-icons';

import { cn } from '@/lib/cn';

export type FaRegularDefinition = Pick<typeof faHandshake, 'icon'>;

function iconGeometry(definition: FaRegularDefinition) {
  const [width, height, , , path] = definition.icon;
  const pathData = Array.isArray(path) ? path.join(' ') : path;
  return {
    viewBox: `0 0 ${width} ${height}`,
    path: pathData,
  };
}

export function FontAwesomeRegularIcon({
  definition,
  size,
  color,
  className,
}: {
  definition: FaRegularDefinition;
  size: number;
  color: string;
  className?: string;
}) {
  const { viewBox, path } = iconGeometry(definition);

  return (
    <svg aria-hidden viewBox={viewBox} width={size} height={size} className={cn('shrink-0', className)}>
      <path fill={color} d={path} />
    </svg>
  );
}