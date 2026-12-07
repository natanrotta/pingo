import { chakra, Flex, Icon, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { FiList, FiUploadCloud } from "@/shared/components/icons";
import type { IconType } from "@/shared/components/icons";

interface ContactImportHubProps {
  onNew: () => void;
  onHistory: () => void;
}

/** Where the modal opens: a new import, or the ones already made. */
export function ContactImportHub({ onNew, onHistory }: ContactImportHubProps) {
  const { t } = useTranslation("contacts");
  return (
    <Flex direction={{ base: "column", sm: "row" }} gap={4} align="stretch">
      <HubCard
        icon={FiUploadCloud}
        title={t("import.hub.new.title")}
        description={t("import.hub.new.body")}
        onClick={onNew}
        dataCy="contact-import-hub-new"
      />
      <HubCard
        icon={FiList}
        title={t("import.hub.history.title")}
        description={t("import.hub.history.body")}
        onClick={onHistory}
        dataCy="contact-import-hub-history"
      />
    </Flex>
  );
}

interface HubCardProps {
  icon: IconType;
  title: string;
  description: string;
  onClick: () => void;
  dataCy: string;
}

function HubCard({ icon, title, description, onClick, dataCy }: HubCardProps) {
  return (
    <chakra.button
      type="button"
      onClick={onClick}
      data-cy={dataCy}
      display="flex"
      flexDirection="column"
      flex="1"
      gap={3}
      alignItems="flex-start"
      textAlign="left"
      p={5}
      borderWidth="1px"
      borderColor="border.default"
      borderRadius="xl"
      bg="bg.surface"
      transition="background-color 0.15s ease, border-color 0.15s ease, transform 0.15s ease"
      _hover={{
        borderColor: "border.brand",
        bg: "bg.subtle",
        transform: "translateY(-2px)",
      }}
      _focusVisible={{ outline: "2px solid", outlineColor: "border.focus" }}
    >
      <Flex
        boxSize={11}
        align="center"
        justify="center"
        borderRadius="lg"
        bg="bg.brand.subtle"
        color="text.brand"
      >
        <Icon as={icon} boxSize={5} />
      </Flex>
      <Text fontSize="md" fontWeight="500" color="text.primary">
        {title}
      </Text>
      <Text fontSize="sm" color="text.secondary">
        {description}
      </Text>
    </chakra.button>
  );
}
