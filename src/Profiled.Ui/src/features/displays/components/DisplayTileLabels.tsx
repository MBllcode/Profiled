export function DisplayTileLabels({ number, name, resolution, primary }: {
  number: number;
  name: string;
  resolution: string;
  primary?: string;
}) {
  return <>
    <span className="display-topology-node-number">{number}</span>
    <strong>{name}</strong>
    <small>{resolution}</small>
    {primary && <em>{primary}</em>}
  </>;
}
