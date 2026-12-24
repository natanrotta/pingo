import { Flex, Image, Stack, Text } from "@chakra-ui/react";
import { BrandMark } from "@/shared/components/layout/BrandMark";
import { DeviceTypeIcon } from "@/shared/components/ui/DeviceTypeIcon";
import { DEVICE_TYPES } from "@pingo/shared-types";
import { DocSection } from "../DocSection";

export function BrandDoc() {
  return (
    <>
      <DocSection id="logo" title="Pingo">
        <Flex align="center" gap={8}>
          <Stack align="center">
            <Image src="/pingo-icon.svg" alt="Pingo" boxSize={12} />
            <Text textStyle="caption">Ícone</Text>
          </Stack>
          <Stack align="center">
            <BrandMark />
            <Text textStyle="caption">Marca animada</Text>
          </Stack>
        </Flex>
      </DocSection>
      <DocSection id="channels" title="Canais">
        <Flex gap={6} wrap="wrap">
          {DEVICE_TYPES.map((type) => (
            <DeviceTypeIcon key={type} type={type} showLabel />
          ))}
        </Flex>
      </DocSection>
    </>
  );
}
