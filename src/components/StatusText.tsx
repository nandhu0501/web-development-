interface StatusTextProps {
  status: string;
  suffix?: string;
}

export function StatusText({ status, suffix }: StatusTextProps) {
  let colorClass = 'text-slate-600';
  if (status === 'Paid' || status === 'Completed') {
    colorClass = 'text-[#16A34A]';
  } else if (status === 'Active') {
    colorClass = 'text-sky-700';
  } else if (status === 'Pending' || status === 'On Hold') {
    colorClass = 'text-[#D97706]';
  } else if (status === 'Overdue' || status === 'Cancelled') {
    colorClass = 'text-[#DC2626]';
  }

  return (
    <span className={`inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap ${colorClass}`}>
      <span>{status}</span>
      {suffix && <span className="font-normal text-slate-500">{suffix}</span>}
    </span>
  );
}
