import { chakra, Icon } from "@chakra-ui/react";
import type { ReactNode } from "react";
import { FiCornerUpLeft } from "@/shared/components/icons";

export function ReplyLabel({ children }: { children: ReactNode }) {
  return (
    <chakra.span
      display="inline-flex"
      alignItems="center"
      gap="1"
      fontSize="2xs"
      color="chat.meta"
    >
      <Icon boxSize="3" aria-hidden>
        <FiCornerUpLeft />
      </Icon>
      {children}
    </chakra.span>
  );
}
