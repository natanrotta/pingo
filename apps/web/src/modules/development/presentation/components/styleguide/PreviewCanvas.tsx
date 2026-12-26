import { SegmentedControl } from "@/shared/components/ui/SegmentedControl";
import { CatalogEditor } from "@/shared/components/catalog/entry";
import { PropertyEditor } from "./PropertyEditor";
import { useState } from "react";
import {
  Box,
  Flex,
  Grid,
  Icon,
  IconButton,
  Stack,
  Text,
  chakra,
} from "@chakra-ui/react";
import {
  FiCheck,
  FiGrid,
  FiMaximize2,
  FiMinimize2,
  FiRotateCcw,
} from "@/shared/components/icons";
import type {
  CatalogEntry,
  CatalogSample,
} from "@/shared/components/catalog/entry";
import { useGuideText } from "../../hooks/useGuideText";
import { PreviewSurface } from "./PreviewSurface";

const widths = ["", "375", "768"] as const;

interface CanvasProps {
  entry: Extract<CatalogEntry, { example: CatalogSample }>;
  sample: CatalogSample;
  onSelect: (sample: CatalogSample) => void;
}

export function PreviewCanvas({ entry, sample, onSelect }: CanvasProps) {
  const t = useGuideText();
  const [outlet, setOutlet] = useState<HTMLDivElement | null>(null);
  const [grid, setGrid] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [width, setWidth] = useState<string>("");
  const [version, setVersion] = useState(0);
  const groups = [
    { title: t("example"), items: [entry.example] },
    { title: t("variants"), items: entry.variants },
    { title: t("states"), items: entry.states ?? [] },
  ].filter((group) => group.items.length);
  const samples = groups.flatMap((group) => group.items);
  return (
    <Grid
      templateColumns={{
        base: "minmax(0,1fr)",
        xl: expanded ? "minmax(0,1fr)" : "minmax(0,1fr) 17rem",
      }}
      borderWidth="1px"
      borderColor="border.default"
      borderRadius="xl"
      overflow="hidden"
    >
      <Flex direction="column" minW={0}>
        <Flex
          align="center"
          justify="space-between"
          px={{ base: 2, md: 4 }}
          py={3}
          gap={1}
          wrap="wrap"
          borderBottomWidth="1px"
          borderColor="border.default"
        >
          <SegmentedControl
            variant="outline"
            value={width}
            ariaLabel={t("width")}
            onChange={setWidth}
            options={widths.map((value) => ({
              value,
              label: value ? value + "px" : t("full"),
            }))}
          />
          <Flex gap={1}>
            {[
              {
                id: "grid",
                title: t("grid"),
                icon: FiGrid,
                pressed: grid,
                click: () => setGrid(!grid),
              },
              {
                id: "reset",
                title: t("reset"),
                icon: FiRotateCcw,
                click: () => setVersion((v) => v + 1),
              },
              {
                id: "expand",
                title: t(expanded ? "shrink" : "focus"),
                icon: expanded ? FiMinimize2 : FiMaximize2,
                pressed: expanded,
                click: () => setExpanded(!expanded),
              },
            ].map((action) => (
              <IconButton
                key={action.id}
                size={{ base: "sm", md: "xs" }}
                title={action.title}
                aria-label={action.title}
                aria-pressed={action.pressed}
                variant={action.pressed ? "subtle" : "ghost"}
                onClick={action.click}
              >
                <Icon as={action.icon} boxSize={4} />
              </IconButton>
            ))}
          </Flex>
        </Flex>
        <Box
          flex={1}
          overflow="auto"
          display="grid"
          gridTemplateColumns="minmax(0,1fr)"
        >
          <PreviewSurface
            key={samples.indexOf(sample) + "-" + version}
            mode={entry.preview ?? "inline"}
            grid={grid}
            width={width ? width + "px" : undefined}
            minH={expanded ? "60dvh" : "clamp(10rem, 24vh, 18rem)"}
          >
            <CatalogEditor.Provider value={{ Editor: PropertyEditor, outlet }}>
              {sample.render()}
            </CatalogEditor.Provider>
          </PreviewSurface>
        </Box>
        <Box
          ref={setOutlet}
          maxH="26rem"
          overflowY="auto"
          css={{ "&:empty": { display: "none" } }}
        />
        <Box
          p={4}
          borderTopWidth="1px"
          borderColor="border.default"
          aria-live="polite"
        >
          <Text fontSize="md" fontWeight="medium">
            {sample.name}
          </Text>
          {sample.description && (
            <Text color="text.muted" fontSize="md" mt={1}>
              {sample.description}
            </Text>
          )}
        </Box>
      </Flex>
      {!expanded && (
        <Stack
          as="aside"
          gap={5}
          p={4}
          borderColor="border.default"
          borderLeftWidth={{ xl: "1px" }}
          borderTopWidth={{ base: "1px", xl: 0 }}
          maxH={{ xl: "37rem" }}
          overflowY="auto"
        >
          {groups.map((group) => (
            <Box key={group.title}>
              <Text textStyle="overline" px={2} color="text.muted" mb={2}>
                {group.title}
              </Text>
              <Flex
                direction={{ base: "row", xl: "column" }}
                wrap="wrap"
                gap={1}
              >
                {group.items.map((item, index) => (
                  <chakra.button
                    key={index}
                    type="button"
                    display="flex"
                    justifyContent="space-between"
                    textAlign="left"
                    alignItems="center"
                    px={2.5}
                    py={2}
                    gap={2}
                    minH={{ base: 11, xl: 9 }}
                    fontSize="md"
                    borderRadius="md"
                    aria-pressed={sample === item}
                    bg={sample === item ? "bg.brand.subtle" : undefined}
                    color={sample === item ? "text.brand" : "text.secondary"}
                    _hover={{
                      bg: sample === item ? "bg.brand.subtle" : "bg.hover",
                    }}
                    onClick={() => onSelect(item)}
                  >
                    {item.name}
                    {sample === item && <Icon as={FiCheck} boxSize={4} />}
                  </chakra.button>
                ))}
              </Flex>
            </Box>
          ))}
        </Stack>
      )}
    </Grid>
  );
}
