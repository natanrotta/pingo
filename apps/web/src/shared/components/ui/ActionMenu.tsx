import { Fragment, memo } from "react";
import { Icon, IconButton } from "@chakra-ui/react";
import {
  MenuContent,
  MenuItem,
  MenuRoot,
  MenuSeparator,
  MenuTrigger,
} from "@/components/ui/menu";
import { FiMoreVertical } from "@/shared/components/icons";
import type { IconType } from "@/shared/components/icons";
import type { RowMenuPlacement } from "@/shared/utils/menuPlacement";
import { useTranslation } from "react-i18next";

export interface ActionMenuItem {
  label: string;
  icon?: IconType;
  onClick: () => void;
  isDisabled?: boolean;
  isDanger?: boolean;
}

interface ActionMenuProps {
  items: ActionMenuItem[];
  /** The accessible name of the button ("Ações de Vendas"). */
  triggerLabel?: string;
  disabled?: boolean;
  /** Fixed side to open on, with no flipping: a row decides it by its place
   *  in the list (`rowMenuPlacement`), so it never depends on a measurement. */
  placement?: RowMenuPlacement;
}

function ActionMenuComponent({
  items,
  triggerLabel,
  disabled,
  placement,
}: ActionMenuProps) {
  const { t } = useTranslation("common");
  const normalItems = items.filter((item) => !item.isDanger);
  const dangerItems = items.filter((item) => item.isDanger);

  return (
    <MenuRoot positioning={placement ? { placement, flip: false } : undefined}>
      {/* v3 drives the trigger with `asChild` instead of v2's `as={IconButton}`,
          and every item needs a stable `value` (it is the selection key). */}
      <MenuTrigger asChild>
        <IconButton
          disabled={disabled}
          aria-label={triggerLabel ?? t("actions.actions")}
          // The recipe's `quiet` icon tool (`.ib`), outside Chakra's typegen.
          variant={"quiet" as "ghost"}
          size="sm"
        >
          <FiMoreVertical />
        </IconButton>
      </MenuTrigger>
      <MenuContent>
        {[...normalItems, ...dangerItems].map((item, index) => (
          <Fragment key={item.label}>
            {index === normalItems.length && index > 0 && <MenuSeparator />}
            <MenuItem
              value={item.label}
              onClick={item.onClick}
              disabled={item.isDisabled}
              {...(item.isDanger && {
                color: "status.error.fg",
                _highlighted: {
                  bg: "status.error.bg",
                  color: "status.error.fg",
                },
              })}
            >
              {item.icon && (
                <Icon
                  boxSize="15px"
                  color={item.isDanger ? "status.error.fg" : undefined}
                >
                  <item.icon />
                </Icon>
              )}
              {item.label}
            </MenuItem>
          </Fragment>
        ))}
      </MenuContent>
    </MenuRoot>
  );
}

export const ActionMenu = memo(ActionMenuComponent);
