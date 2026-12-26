import { SectionCard } from "@/shared/components/ui/SectionCard";
import { Link } from "react-router-dom";
import type { ReactNode } from "react";
import { Heading } from "@chakra-ui/react";

interface StyleguideSectionProps {
  id: string;
  title: string;
  to: string;
  children: ReactNode;
}

/** One block of the styleguide: a panel with a title, reachable by `data-cy`. */
export function StyleguideSection({
  id,
  title,
  to,
  children,
}: StyleguideSectionProps) {
  return (
    <SectionCard
      animateOnMount={false}
      as="section"
      data-cy={`styleguide-${id}`}
      p={{ base: 4, md: 6 }}
    >
      <Heading as="h2" textStyle="title" mb={4}>
        <Link to={to}>{title}</Link>
      </Heading>
      {children}
    </SectionCard>
  );
}
