import { useLocation } from "react-router-dom";
import { PageTabs } from "@/shared/components/ui/PageTabs";
import { useCallback, useState } from "react";
import {
  Badge,
  Box,
  Spinner,
  Button,
  Code,
  Flex,
  Icon,
  IconButton,
  SimpleGrid,
  Text,
} from "@chakra-ui/react";

import type { GuideEntry } from "../hooks/useCatalog";
import { useGuideText } from "../hooks/useGuideText";
import { loadUsage, useGuideResource } from "../hooks/useGuideResource";
import { DocHeader } from "./DocHeader";
import { DocSection } from "./DocSection";
import { PreviewCanvas } from "./PreviewCanvas";
import { RulesAside } from "./RulesAside";
import { SampleCard } from "./SampleCard";
import { useGuideCopy } from "../hooks/useGuideCopy";

function Usage({ entry }: { entry: GuideEntry }) {
  const t = useGuideText();
  const { data, failed, retry } = useGuideResource(loadUsage);
  const modules = data
    ? [...new Set(entry.components.flatMap((name) => data[name] ?? []))].sort()
    : null;
  return (
    <SimpleGrid columns={{ base: 1, lg: 2 }} gap={5}>
      <RulesAside entry={entry} />
      <Box
        p={5}
        borderWidth="1px"
        borderColor="border.default"
        borderRadius="xl"
      >
        <Text textStyle="label" mb={4}>
          {t("modules")}
        </Text>
        {failed ? (
          <Button variant="outline" onClick={retry}>
            {t("error")} · {t("retry")}
          </Button>
        ) : modules === null ? (
          <Spinner size="xs" />
        ) : modules.length === 0 ? (
          <Text color="text.muted">{t("unused")}</Text>
        ) : (
          <Flex gap={2} wrap="wrap">
            {modules.map((name) => (
              <Code key={name}>{name}</Code>
            ))}
          </Flex>
        )}
      </Box>
    </SimpleGrid>
  );
}

function Source({ entry }: { entry: GuideEntry }) {
  const t = useGuideText();
  const { data, failed, retry } = useGuideResource(entry.loadSource);
  const { copy, label, icon } = useGuideCopy(data ?? "");
  if (failed)
    return (
      <Button variant="outline" onClick={retry}>
        {t("error")} · {t("retry")}
      </Button>
    );
  if (!data) return <Spinner />;
  return (
    <Box
      borderWidth="1px"
      borderColor="border.default"
      borderRadius="xl"
      overflow="hidden"
    >
      <Flex
        justify="space-between"
        align="center"
        px={5}
        py={3}
        borderBottomWidth="1px"
        borderColor="border.default"
      >
        <Text textStyle="label">{t("codeTitle")}</Text>
        <IconButton
          aria-label={label}
          title={label}
          variant="ghost"
          size="sm"
          onClick={copy}
        >
          <Icon as={icon} />
        </IconButton>
      </Flex>
      <Box
        as="pre"
        p={5}
        fontSize="sm"
        overflow="auto"
        bg="bg.subtle"
        maxH="65dvh"
        tabIndex={0}
      >
        <code>{data}</code>
      </Box>
    </Box>
  );
}

export function ComponentDoc({ entry }: { entry: GuideEntry }) {
  const t = useGuideText();
  const [tab, setTab] = useState("playground");
  const { hash } = useLocation();
  const [sample, setSample] = useState(
    () =>
      entry.variants.find((v) => v.id && v.id === hash.slice(1)) ??
      entry.example,
  );
  const onChoose = useCallback((item: GuideEntry["example"]) => {
    setSample(item);
    setTab("playground");
  }, []);
  const mode = entry.preview ?? "inline";
  const tabs = ["playground", "compare", "usage", "source"];
  return (
    <>
      <DocHeader
        title={entry.name}
        description={entry.description}
        meta={
          <>
            <Code color="text.muted" size="sm" variant="subtle">
              {entry.components[0]}
            </Code>
            {entry.status === "draft" && (
              <Badge colorPalette="purple">{t("draft")}</Badge>
            )}
          </>
        }
      />
      <PageTabs
        ariaLabel={entry.name}
        px={0}
        items={tabs.map((value) => ({ value, label: t(value) }))}
        value={tab}
        onChange={setTab}
      >
        <Box pt={tab === "compare" ? 0 : 6}>
          {tab === "playground" && (
            <PreviewCanvas entry={entry} sample={sample} onSelect={setSample} />
          )}
          {tab === "compare" &&
            [
              {
                name: t("variants"),
                items: [entry.example, ...entry.variants],
              },
              { name: t("states"), items: entry.states ?? [] },
            ].map((group) =>
              group.items.length ? (
                <DocSection key={group.name} id={group.name} title={group.name}>
                  <SimpleGrid
                    columns={
                      mode === "block"
                        ? { base: 1, "2xl": 2 }
                        : { base: 1, md: 2, xl: 3 }
                    }
                    gap={4}
                  >
                    {group.items.map((item, index) => (
                      <SampleCard
                        key={index}
                        sample={item}
                        mode={mode}
                        onChoose={onChoose}
                      />
                    ))}
                  </SimpleGrid>
                </DocSection>
              ) : null,
            )}
          {tab === "usage" && <Usage entry={entry} />}
          {tab === "source" && <Source entry={entry} />}
        </Box>
      </PageTabs>
    </>
  );
}
