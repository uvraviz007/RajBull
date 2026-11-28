import type { HTMLAttributes } from "react";
import { cn } from "@/utils/cn";

export type ContainerSize = "sm" | "md" | "lg" | "xl";

const SIZE_CLASSES: Record<ContainerSize, string> = {
  sm: "max-w-3xl",
  md: "max-w-5xl",
  lg: "max-w-7xl",
  xl: "max-w-[90rem]",
};

export interface ContainerProps extends HTMLAttributes<HTMLDivElement> {
  size?: ContainerSize;
}

/**
 * Centered responsive page width container.
 */
export function Container({ size = "lg", className, children, ...props }: ContainerProps) {
  return (
    <div className={cn("mx-auto w-full px-4 sm:px-6 lg:px-8", SIZE_CLASSES[size], className)} {...props}>
      {children}
    </div>
  );
}
