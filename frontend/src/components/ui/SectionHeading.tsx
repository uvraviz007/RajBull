import { Badge } from "@/components/ui/Badge";
import { cn } from "@/utils/cn";

export interface SectionHeadingProps {
  eyebrow?: string;
  title: string;
  description?: string;
  align?: "left" | "center";
  as?: "h1" | "h2" | "h3";
  headingId?: string;
  inverted?: boolean;
  className?: string;
}

/**
 * Consistent section title block with optional eyebrow badge and subtitle.
 */
export function SectionHeading({
  eyebrow,
  title,
  description,
  align = "center",
  as: HeadingTag = "h2",
  headingId,
  inverted = false,
  className,
}: SectionHeadingProps) {
  return (
    <div
      className={cn(
        "max-w-3xl",
        align === "center" ? "mx-auto text-center" : "text-left",
        className,
      )}
    >
      {eyebrow && (
        <Badge
          variant={inverted ? "highlight" : "primary"}
          size="md"
          className="mb-3"
        >
          {eyebrow}
        </Badge>
      )}
      <HeadingTag
        id={headingId}
        className={cn(
          "text-2xl font-bold sm:text-3xl lg:text-4xl",
          inverted ? "text-white" : "text-[var(--color-primary)]",
        )}
      >
        {title}
      </HeadingTag>
      {description && (
        <p
          className={cn(
            "mt-3 text-base sm:text-lg",
            inverted ? "text-[var(--text-on-dark-muted)]" : "text-[var(--text-secondary)]",
          )}
        >
          {description}
        </p>
      )}
    </div>
  );
}
