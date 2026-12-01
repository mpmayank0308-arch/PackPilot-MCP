import type { ReactNode } from "react";
import TypewriterText from "../ui/TypewriterText";

export default function PageHeader({
  eyebrow = "PACKPILOT WORKSPACE",
  title,
  description,
  action,
}: {
  eyebrow?: string;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <header className="page-header">
      <div className="page-header-copy">
        <p className="eyebrow">{eyebrow}</p>
        <h1 className="page-title">
          <TypewriterText text={title} />
        </h1>
        <p className="page-description">{description}</p>
      </div>
      {action}
    </header>
  );
}
