export interface ScheduleChange {
  label: string;
  before?: string;
  after?: string;
}

export default function ScheduleDiff({ changes }: { changes: ScheduleChange[] }) {
  if (changes.length === 0) {
    return <p className="muted">No schedule changes were provided for comparison.</p>;
  }

  return (
    <div className="table-wrap">
      <table className="data-table">
        <thead><tr><th>Schedule detail</th><th>Before</th><th>After</th></tr></thead>
        <tbody>
          {changes.map((change) => (
            <tr key={change.label}>
              <td>{change.label}</td>
              <td>{change.before ?? "Not provided"}</td>
              <td>{change.after ?? "Not provided"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}