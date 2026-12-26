import { useLocation } from "react-router-dom";
import { PageTabs } from "@/shared/components/ui/PageTabs";
import { CopyButton } from "@/shared/components/ui/CopyButton";
import { useCallback, useState } from "react";
import {
  Theme,
  Heading,
  Box,
  Button,
  Code,
  Flex,
  SimpleGrid,
  Text,
} from "@chakra-ui/react";

import {
  FiBookOpen,
  FiCode,
  FiGrid,
  FiMousePointer,
} from "@/shared/components/icons";
import { LoadingIndicator } from "@/shared/components/ui/LoadingIndicator";
import type { GuideEntry } from "../../hooks/useCatalog";
import { useGuideText } from "../../hooks/useGuideText";
import { loadUsage, useGuideResource } from "../../hooks/useGuideResource";
import { DocHeader } from "./DocHeader";
import { DocSection } from "./DocSection";
import { PreviewCanvas } from "./PreviewCanvas";
import { RulesAside } from "./RulesAside";
import { SampleCard } from "./SampleCard";

function Usage({ entry }: { entry: GuideEntry }) {
  const t = useGuideText();
  const { data, failed, retry } = useGuideResource(loadUsage);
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
        ) : !data ? (
          <LoadingIndicator size="xs" muted />
        ) : (
          entry.components.map((name) => (
            <Box key={name} mb={3}>
              <Code>{name}</Code>
              <Text
                mt={1}
                fontSize="sm"
                color="text.secondary"
                overflowWrap="anywhere"
              >
                {data[name]?.join(", ") || t("unused")}
              </Text>
            </Box>
          ))
        )}
      </Box>
    </SimpleGrid>
  );
}

function Source({ entry }: { entry: GuideEntry }) {
  const t = useGuideText();
  const { data, failed, retry } = useGuideResource(entry.loadSource);

  if (failed)
    return (
      <Button variant="outline" onClick={retry}>
        {t("error")} · {t("retry")}
      </Button>
    );
  if (!data) return <LoadingIndicator />;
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
        <CopyButton ariaLabel={t("copy")} value={data} />
      </Flex>
      <Box
        as="pre"
        p={5}
        fontSize="md"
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

type InteractiveEntry = Extract<GuideEntry, { example: object }>;
export function ComponentDoc({ entry }: { entry: GuideEntry }) {
  const t = useGuideText();
  const [tab, setTab] = useState("playground");
  const { hash } = useLocation();
  const [sample, setSample] = useState(() =>
    entry.group === "fundamentos"
      ? undefined
      : ([entry.example, ...entry.variants, ...(entry.states ?? [])].find(
          (v) => v.id && v.id === hash.slice(1),
        ) ?? entry.example),
  );
  const onChoose = useCallback((item: InteractiveEntry["example"]) => {
    setSample(item);
    setTab("playground");
  }, []);
  const mode =
    entry.group === "fundamentos" ? "block" : (entry.preview ?? "inline");
  const tabs = [
    { id: "playground", icon: FiMousePointer },
    { id: "compare", icon: FiGrid },
    { id: "usage", icon: FiBookOpen },
    { id: "source", icon: FiCode },
  ];
  return (
    <>
      <DocHeader
        title={entry.title}
        description={entry.description}
        meta={
          <Code color="text.muted" size="sm" variant="subtle">
            {entry.components[0]}
          </Code>
        }
      />
      <PageTabs
        px={0}
        ariaLabel={entry.title}
        items={tabs.map((item) => ({
          value: item.id,
          icon: <item.icon />,
          label: t(item.id),
        }))}
        value={tab}
        onChange={setTab}
      >
        <Box pt={tab === "compare" ? 0 : 6}>
          {tab === "playground" &&
            (entry.group === "fundamentos" ? (
              entry.Doc ? (
                <entry.Doc />
              ) : (
                <entry.Preview />
              )
            ) : (
              <PreviewCanvas
                entry={entry}
                sample={sample ?? entry.example}
                onSelect={setSample}
              />
            ))}
          {tab === "compare" &&
            entry.group !== "fundamentos" &&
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
          {tab === "compare" && (
            <DocSection id="themes" title={t("themes")}>
              <SimpleGrid columns={{ base: 1, lg: 2 }} gap={4}>
                {(["light", "dark"] as const).map((mode) => (
                  <Theme
                    key={mode}
                    appearance={mode}
                    bg="bg.surface"
                    color="text.primary"
                    borderRadius="xl"
                    borderWidth="1px"
                    borderColor="border.default"
                    p={5}
                    minW={0}
                    overflow="auto"
                  >
                    <Heading as="h3" size="sm" mb={4}>
                      {mode === "light" ? "Claro" : "Escuro"}
                    </Heading>
                    {sample ? sample.render() : <entry.Preview />}
                  </Theme>
                ))}
              </SimpleGrid>
            </DocSection>
          )}
          {tab === "compare" &&
            entry.group !== "fundamentos" &&
            entry.components.length > 1 && (
              <DocSection id="components" title={t("components")}>
                <entry.Preview />
              </DocSection>
            )}
          {tab === "usage" && <Usage entry={entry} />}
          {tab === "source" && <Source entry={entry} />}
        </Box>
      </PageTabs>
    </>
  );
}
