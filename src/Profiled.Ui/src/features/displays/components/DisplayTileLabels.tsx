export function DisplayTileLabels({ number, name, resolution, refresh, primary }: {
  number: number;
  name: string;
  resolution: string;
  /** The refresh rate on its own line, under the resolution. */
  refresh?: string;
  primary?: string;
}) {
  return <>
    <span className="display-topology-node-number">{number}</span>
    <strong>{name}</strong>
    <small>{resolution}</small>
    {refresh && <small className="display-tile-refresh">{refresh}</small>}
    {primary && <em>{primary}</em>}
  </>;
}
