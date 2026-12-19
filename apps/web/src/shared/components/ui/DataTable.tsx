import { Virtuoso } from "react-virtuoso";
import { useMemo, useState, type KeyboardEvent, type ReactNode } from "react";
import { Box, chakra, Flex } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

export interface DataTableColumn<Row> {
  key: string;
  header: ReactNode;
  /** A CSS grid track: `minmax(0, 1fr)`, `120px`. Defaults to `minmax(0, 1fr)`.
   *  Never one sized by content (`auto`, `max-content`): every row is its own
   *  grid, so the header and each row would size it apart. */
  width?: string;
  align?: "start" | "end" | "center";
  render: (row: Row) => ReactNode;
}

/** A titled run of rows (`.glabel`): the table split by a category. */
export interface DataTableGroup<Row> {
  key: string;
  /** The text of the label band, also the name of the group. */
  label: string;
  /** A 14px glyph or logo before the label. */
  icon?: ReactNode;
  rows: Row[];
}

interface DataTableProps<Row> {
  columns: DataTableColumn<Row>[];
  rows: Row[];
  /** Draws the rows split under labels instead of `rows` (which then only
   *  decides whether the table is empty). */
  groups?: DataTableGroup<Row>[];
  getRowId: (row: Row) => string;
  /** The accessible name of the table. */
  ariaLabel: string;
  /** Makes a row a button: click, Enter or Space. */
  onRowClick?: (row: Row) => void;
  /** Mouse over or keyboard focus on a row: warm what it opens. */
  onRowHover?: (row: Row) => void;
  /** The row drawn as selected (an ink bar on its left edge). A screen reader
   *  hears "Selecionado" in its first cell: `aria-selected` is not allowed on
   *  a row of a `table` (only of a `grid`). */
  selectedId?: string | null;
  /** Actions that appear on hover and keyboard focus, at the end of the row. */
  renderRowActions?: (row: Row) => ReactNode;
  /** The width of the actions column. Fixed, not `auto`: every row is its own
   *  grid, so a track sized by its content would differ between the header
   *  (empty) and the rows (the buttons) and shift every column. Defaults to
   *  one small icon button (`ActionMenu`). */
  actionsWidth?: string;
  /** Row height (`.tr`). */
  rowHeight?: string;
  virtualize?: boolean;
  /** Shown instead of the rows when there is none. */
  empty?: ReactNode;
  /** After the last row, inside the scroll: the "load more" of a long list
   *  (a sentinel that loads the next page as it comes into view). */
  footer?: ReactNode;
  /** Below this width the table scrolls sideways instead of squeezing its
   *  columns (a phone). */
  minWidth?: string;
}

const ALIGN = {
  start: "flex-start",
  end: "flex-end",
  center: "center",
} as const;

/**
 * The table (`.th` / `.tr`): grid rows split by hairlines under a header band
 * that stays in place while the rows scroll. Give the parent a height (the
 * panel inside a page that never scrolls) and the table scrolls inside it.
 */
export function DataTable<Row>({
  columns,
  rows,
  groups,
  getRowId,
  ariaLabel,
  onRowClick,
  onRowHover,
  selectedId,
  renderRowActions,
  actionsWidth = "32px",
  virtualize = true,
  rowHeight = "52px",
  empty,
  footer,
  minWidth,
}: DataTableProps<Row>) {
  const { t } = useTranslation("common");
  const [viewport, setViewport] = useState<HTMLDivElement | null>(null);
  const windowed = virtualize && rows.length > 100;
  type Entry =
    | { kind: "header"; group: DataTableGroup<Row> }
    | { kind: "row"; row: Row; label?: string };
  const items = useMemo<Entry[]>(() => {
    if (!windowed) return [];
    if (!groups) return rows.map((row) => ({ kind: "row", row }));
    const entries: Entry[] = [];
    for (const group of groups) {
      entries.push({ kind: "header", group });
      for (const row of group.rows)
        entries.push({ kind: "row", row, label: group.label });
    }
    return entries;
  }, [groups, rows, windowed]);
  const template = [
    ...columns.map((column) => column.width ?? "minmax(0, 1fr)"),
    ...(renderRowActions ? [actionsWidth] : []),
  ].join(" ");

  const gridRow = {
    display: "grid",
    gridTemplateColumns: template,
    alignItems: "center",
    gap: "4",
    px: "5",
    minW: minWidth,
  } as const;

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>, row: Row) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onRowClick?.(row);
    }
  };

  const renderRow = (row: Row, index: number, groupLabel?: string) => {
    const id = getRowId(row);
    const isSelected = id === selectedId;
    return (
      <Box
        key={id}
        role="row"
        aria-rowindex={windowed ? index + 2 : undefined}
        data-cy="data-table-row"
        data-selected={isSelected || undefined}
        tabIndex={onRowClick ? 0 : undefined}
        onClick={onRowClick ? () => onRowClick(row) : undefined}
        onKeyDown={
          onRowClick ? (event) => handleKeyDown(event, row) : undefined
        }
        onMouseEnter={onRowHover ? () => onRowHover(row) : undefined}
        onFocus={
          onRowHover
            ? (event) => {
                if (event.target === event.currentTarget) onRowHover(row);
              }
            : undefined
        }
        className="group"
        {...gridRow}
        minH={rowHeight}
        borderBottomWidth="1px"
        borderColor="border.subtle"
        cursor={onRowClick ? "pointer" : undefined}
        bg={isSelected ? "bg.brand.subtle" : undefined}
        boxShadow={
          isSelected ? "inset 2px 0 0 {colors.border.brand}" : undefined
        }
        transition="background-color 120ms ease"
        _hover={{ bg: isSelected ? "bg.brand.subtle" : "bg.muted" }}
        _last={{ borderBottomWidth: 0 }}
        _focusVisible={{
          outline: "2px solid",
          outlineColor: "border.brand",
          outlineOffset: "-2px",
        }}
      >
        {columns.map((column, index) => (
          <Flex
            key={column.key}
            role="cell"
            justify={ALIGN[column.align ?? "start"]}
            align="center"
            minW={0}
            fontSize="sm"
            color="text.primary"
          >
            {groupLabel && index === 0 && (
              <chakra.span srOnly>{groupLabel} · </chakra.span>
            )}
            {isSelected && index === 0 ? (
              <chakra.span srOnly>{`${t("table.selected")}: `}</chakra.span>
            ) : null}
            {column.render(row)}
          </Flex>
        ))}
        {renderRowActions ? (
          <Flex
            role="cell"
            justify="flex-end"
            gap="1"
            // Revealed on hover and on keyboard focus; always there on touch.
            opacity={{ base: 1, md: 0 }}
            _groupHover={{ opacity: 1 }}
            _groupFocusWithin={{ opacity: 1 }}
            transition="opacity 150ms ease"
            onClick={(event) => event.stopPropagation()}
          >
            {renderRowActions(row)}
          </Flex>
        ) : null}
      </Box>
    );
  };

  const renderHeader = (group: DataTableGroup<Row>, index?: number) => (
    <Box
      role="row"
      aria-rowindex={index !== undefined ? index + 2 : undefined}
      minW={minWidth}
    >
      <Flex
        role="rowheader"
        align="center"
        gap="2"
        px="5"
        pt="4"
        pb="1.5"
        textStyle="overline"
        color="text.secondary"
      >
        {group.icon ? (
          <chakra.span display="inline-flex" boxSize="3.5" aria-hidden>
            {group.icon}
          </chakra.span>
        ) : null}
        {group.label}
        <chakra.span
          textStyle="numeric"
          fontSize="2xs"
          color="text.muted"
          aria-hidden
        >
          {group.rows.length}
        </chakra.span>
      </Flex>
    </Box>
  );
  return (
    <Box
      ref={windowed ? setViewport : undefined}
      maxH={windowed ? "75dvh" : undefined}
      aria-rowcount={windowed ? items.length + 1 + (footer ? 1 : 0) : undefined}
      role="table"
      aria-label={ariaLabel}
      data-cy="data-table"
      overflow="auto"
      flex="1"
      minH={0}
      position="relative"
    >
      <Box
        role="row"
        aria-rowindex={windowed ? 1 : undefined}
        {...gridRow}
        position="sticky"
        top={0}
        zIndex={1}
        h="34px"
        bg="bg.sunken"
        borderBottomWidth="1px"
        borderColor="border.subtle"
        fontSize="xs"
        color="text.muted"
      >
        {columns.map((column) => (
          <Flex
            key={column.key}
            role="columnheader"
            justify={ALIGN[column.align ?? "start"]}
            minW={0}
            truncate
          >
            {column.header}
          </Flex>
        ))}
        {renderRowActions ? <Box role="columnheader" aria-hidden /> : null}
      </Box>

      {rows.length === 0 && empty ? (
        <Box role="row">
          <Box role="cell">{empty}</Box>
        </Box>
      ) : null}

      {windowed
        ? viewport && (
            <Virtuoso<Entry>
              customScrollParent={viewport}
              data={items}
              increaseViewportBy={350}
              computeItemKey={(_, item) =>
                item.kind === "header"
                  ? "group:" + item.group.key
                  : "row:" + getRowId(item.row)
              }
              itemContent={(index, item) =>
                item.kind === "header"
                  ? renderHeader(item.group, index)
                  : renderRow(item.row, index, item.label)
              }
            />
          )
        : groups
          ? groups.map((group) => (
              <Box
                key={group.key}
                role="rowgroup"
                aria-label={group.label}
                data-cy="data-table-group"
              >
                {renderHeader(group)}
                {group.rows.map((row, index) => renderRow(row, index))}
              </Box>
            ))
          : rows.map((row, index) => renderRow(row, index))}
      {footer ? (
        <Box
          role="row"
          aria-rowindex={windowed ? items.length + 2 : undefined}
          minW={minWidth}
          data-cy="data-table-footer"
        >
          <Box role="cell">{footer}</Box>
        </Box>
      ) : null}
    </Box>
  );
}
