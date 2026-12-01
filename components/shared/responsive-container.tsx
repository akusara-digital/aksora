"use client";

import { cloneElement, isValidElement, useEffect, useRef, useState, type ReactElement, type ReactNode } from "react";

type Props = {
  width?: number | string;
  height?: number | string;
  minWidth?: number;
  minHeight?: number;
  className?: string;
  children: ReactNode;
};

export function ResponsiveContainer({
  width = "100%",
  height = "100%",
  minWidth = 1,
  minHeight = 1,
  className,
  children,
}: Props) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    const measure = () => {
      const { width: measuredWidth, height: measuredHeight } = element.getBoundingClientRect();
      if (measuredWidth >= minWidth && measuredHeight >= minHeight) {
        setSize({ width: Math.floor(measuredWidth), height: Math.floor(measuredHeight) });
      } else {
        setSize(null);
      }
    };

    measure();

    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }

    const observer = new ResizeObserver(() => {
      requestAnimationFrame(measure);
    });
    observer.observe(element);

    return () => observer.disconnect();
  }, [minHeight, minWidth]);

  const content =
    size && isValidElement(children)
      ? cloneElement(children as ReactElement<{ width?: number; height?: number }>, {
          width: (children.props as { width?: number }).width ?? size.width,
          height: (children.props as { height?: number }).height ?? size.height,
        })
      : size
        ? children
        : null;

  return (
    <div
      ref={ref}
      className={className}
      style={{
        width,
        height,
        minWidth,
        minHeight,
      }}
    >
      {content}
    </div>
  );
}
