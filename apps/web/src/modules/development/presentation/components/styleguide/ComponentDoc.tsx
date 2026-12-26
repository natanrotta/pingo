import { useState, useEffect } from "react";
import {
  Box,
  Button,
  Code,
  Flex,
  Heading,
  Link,
  Stack,
  Text,
  Theme,
} from "@chakra-ui/react";
import { PageTabs } from "@/shared/components/ui/PageTabs";
import { CopyButton } from "@/shared/components/ui/CopyButton";
import { LoadingIndicator } from "@/shared/components/ui/LoadingIndicator";
import { RetryNotice } from "@/shared/components/ui/RetryNotice";
import { SegmentedControl } from "@/shared/components/ui/SegmentedControl";
import { Link as RouterLink } from "react-router-dom";
import { pages, type GuideEntry } from "../../hooks/useCatalog";

const loadUsage = async () =>
  (await import("virtual:pingo-guide-usage")).default;

function Resource<T>({
  load,
  children,
}: {
  load: () => Promise<T>;
  children: (data: T) => React.ReactNode;
}) {
  const [data, setData] = useState<T>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    load().then(
      (value) => {
        if (current) setData(value);
      },
      () => {
        if (current) setFailed(true);
      },
    );
    return () => {
      current = false;
    };
  }, [load, attempt]);
  if (failed)
    return (
      <RetryNotice
        title="Não foi possível carregar"
        description="Verifique a conexão com o servidor local."
        retryLabel="Tentar novamente"
        onRetry={() => {
          setFailed(false);
          setAttempt((n) => n + 1);
        }}
      />
    );
  return data === undefined ? <LoadingIndicator muted /> : children(data);
}

const tabs = [
  { value: "test", label: "Testar" },
  { value: "compare", label: "Comparar" },
  { value: "usage", label: "Uso" },
  { value: "source", label: "Código" },
];

export function ComponentDoc({ entry }: { entry: GuideEntry }) {
  const [tab, setTab] = useState("test");
  const [width, setWidth] = useState("full");
  const [revision, setRevision] = useState(0);
  const index = pages.indexOf(entry);
  const previous = pages[index - 1];
  const next = pages[index + 1];
  const Example = entry.Playground ?? entry.Preview;
  return (
    <Stack gap="5" minW={0}>
      <Heading as="h1" textStyle="title" fontSize="2xl">
        {entry.title}
      </Heading>
      <Text color="text.secondary">{entry.description}</Text>
      <Flex gap="2" wrap="wrap">
        {entry.components.map((name) => (
          <Code key={name}>{name}</Code>
        ))}
      </Flex>
      <PageTabs
        px={0}
        ariaLabel="Documentação"
        items={tabs}
        value={tab}
        onChange={setTab}
      >
        <Stack pt="5" gap="4" minW={0}>
          {tab === "test" && (
            <>
              <Flex justify="space-between" align="center" gap="2" wrap="wrap">
                <SegmentedControl
                  ariaLabel="Largura do exemplo"
                  value={width}
                  onChange={setWidth}
                  options={[
                    { value: "full", label: "Livre" },
                    { value: "375px", label: "375 px" },
                  ]}
                />
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setRevision((n) => n + 1)}
                >
                  Reiniciar
                </Button>
              </Flex>
              <Box
                key={revision}
                mx="auto"
                w={width}
                maxW="full"
                overflowX="auto"
                p="4"
                borderWidth="1px"
                borderColor="border.subtle"
                borderRadius="xl"
                bg="bg.surface"
              >
                <Example />
              </Box>
            </>
          )}
          {tab === "compare" &&
            (["light", "dark"] as const).map((mode) => (
              <Theme
                key={mode}
                appearance={mode}
                color="text.primary"
                bg="bg.surface"
                borderWidth="1px"
                borderColor="border.subtle"
                borderRadius="xl"
                p="4"
                overflowX="auto"
              >
                <Heading as="h2" size="sm" mb="4">
                  {mode === "light" ? "Claro" : "Escuro"}
                </Heading>
                <entry.Preview />
              </Theme>
            ))}
          {tab === "usage" && (
            <>
              <Text>{entry.rule}</Text>
              <Heading as="h2" size="sm">
                Imports diretos por módulo
              </Heading>
              <Resource load={loadUsage}>
                {(usage) =>
                  entry.components.map((name) => (
                    <Flex key={name} wrap="wrap" align="center" gap="2">
                      <Code>{name}</Code>
                      <Text fontSize="sm">
                        {usage[name]?.join(", ") ??
                          "Sem import direto nas telas"}
                      </Text>
                    </Flex>
                  ))
                }
              </Resource>
            </>
          )}
          {tab === "source" && (
            <Resource load={entry.loadSource}>
              {(code) => (
                <Box borderRadius="lg" bg="bg.subtle" p="4">
                  <Flex align="center" justify="space-between">
                    <Text textStyle="label">Exemplo completo</Text>
                    <CopyButton value={code} ariaLabel="Copiar código" />
                  </Flex>
                  <Box
                    as="pre"
                    tabIndex={0}
                    overflow="auto"
                    maxH="65dvh"
                    textStyle="mono"
                    mt="3"
                  >
                    <code>{code}</code>
                  </Box>
                </Box>
              )}
            </Resource>
          )}
        </Stack>
      </PageTabs>
      <Flex
        as="nav"
        aria-label="Outros exemplos"
        justify="space-between"
        gap="4"
        borderTopWidth="1px"
        borderColor="border.subtle"
        pt="4"
        fontSize="sm"
      >
        {previous && (
          <Link asChild color="text.brand">
            <RouterLink to={previous.to}>← {previous.title}</RouterLink>
          </Link>
        )}
        {next && (
          <Link asChild color="text.brand" ms="auto" textAlign="end">
            <RouterLink to={next.to}>{next.title} →</RouterLink>
          </Link>
        )}
      </Flex>
    </Stack>
  );
}
