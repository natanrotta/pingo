import { Fragment, memo } from "react";
import { Box, chakra, Flex, Icon, Text } from "@chakra-ui/react";
import { FiCheck } from "@/shared/components/icons";

interface StepperProps {
  /** The names of the steps, in order. */
  steps: string[];
  /** The index of the step on screen. */
  current: number;
  /** The accessible name of the list ("Etapas"). */
  ariaLabel: string;
  /** Going back to a step already done. Absent: the steps are only shown. */
  onStepClick?: (index: number) => void;
}

/** The steps of a flow in a modal: numbered circles joined by a line, a tick
 *  on each one done, the current one in ink. */
export const Stepper = memo(function Stepper({
  steps,
  current,
  ariaLabel,
  onStepClick,
}: StepperProps) {
  return (
    <Flex
      as="ol"
      align="center"
      justify="center"
      gap="3"
      aria-label={ariaLabel}
      data-cy="stepper"
    >
      {steps.map((label, index) => {
        const isDone = index < current;
        const isCurrent = index === current;
        const canClick = Boolean(onStepClick) && isDone;
        return (
          <Fragment key={label}>
            {index > 0 ? (
              <Box
                aria-hidden
                flex="1"
                maxW="120px"
                minW="6"
                h="1px"
                bg={index <= current ? "border.brand" : "border.default"}
              />
            ) : null}
            <Flex
              as="li"
              align="center"
              aria-current={isCurrent ? "step" : undefined}
            >
              <chakra.button
                type="button"
                display="flex"
                alignItems="center"
                gap="2"
                disabled={!canClick}
                cursor={canClick ? "pointer" : "default"}
                onClick={canClick ? () => onStepClick?.(index) : undefined}
                data-cy={`stepper-step-${index}`}
              >
                <Flex
                  align="center"
                  justify="center"
                  boxSize="7"
                  borderRadius="full"
                  borderWidth="1px"
                  borderColor={
                    isDone || isCurrent ? "border.brand" : "border.default"
                  }
                  bg={isDone || isCurrent ? "bg.brand.solid" : "bg.surface"}
                  color={
                    isDone || isCurrent ? "text.onBrand" : "text.secondary"
                  }
                  fontSize="xs"
                  fontWeight="600"
                  flexShrink={0}
                >
                  {isDone ? (
                    <Icon boxSize="3.5" aria-hidden>
                      <FiCheck />
                    </Icon>
                  ) : (
                    index + 1
                  )}
                </Flex>
                <Text
                  fontSize="sm"
                  fontWeight={isCurrent ? "600" : "500"}
                  color={isCurrent ? "text.primary" : "text.secondary"}
                  whiteSpace="nowrap"
                >
                  {label}
                </Text>
              </chakra.button>
            </Flex>
          </Fragment>
        );
      })}
    </Flex>
  );
});
