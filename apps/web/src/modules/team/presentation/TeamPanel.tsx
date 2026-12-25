import { useState, type ReactNode } from "react";
import {
  Box,
  Button,
  Flex,
  IconButton,
  Spinner,
  Stack,
  Table,
  Text,
} from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { effectiveFeatures, type AccountSeatDTO } from "@pingo/shared-types";
import {
  MenuRoot,
  MenuTrigger,
  MenuContent,
  MenuItem,
} from "@/components/ui/menu";
import { FiMoreHorizontal, FiPlus } from "@/shared/components/icons";
import { StatusBadge } from "@/shared/components/ui/StatusBadge";
import { LoadMoreFooter } from "@/shared/components/ui/LoadMoreFooter";
import { retryDeadline } from "@/core/errors/AppError";
import { useTeam } from "../application/useTeam";
import type { Team } from "../domain/team";
import { TeamAccessModal } from "./TeamAccessModal";

export function TeamPanel({
  account,
  heading,
}: {
  account: AccountSeatDTO;
  heading?: ReactNode;
}) {
  const { t } = useTranslation("settings");
  const { data, list, action } = useTeam(account);
  const [editor, setEditor] = useState<"invite" | Team["members"][number]>();
  const member = editor === "invite" ? undefined : editor;
  if (!data && list.isError)
    return (
      <Stack gap="4">
        <Box>{heading}</Box>
        <Button alignSelf="start" onClick={() => void list.refetch()}>
          {t("team.retry")}
        </Button>
      </Stack>
    );
  if (!data)
    return (
      <Stack gap="4">
        <Box>{heading}</Box>
        <Spinner />
      </Stack>
    );
  return (
    <Stack gap="4">
      <Flex align="center" gap="3">
        {heading}
        <Button
          ms="auto"
          flexShrink="0"
          disabled={action.isPending}
          onClick={() => setEditor("invite")}
        >
          <FiPlus />
          {t("team.invite")}
        </Button>
      </Flex>
      <Box
        bg="bg.surface"
        borderRadius="xl"
        borderWidth="1px"
        borderColor="border.subtle"
        overflowX="auto"
      >
        <Table.Root size="sm" aria-label={t("team.people")}>
          <Table.Header>
            <Table.Row>
              <Table.ColumnHeader>
                {t("profile.name")} / {t("profile.email")}
              </Table.ColumnHeader>
              <Table.ColumnHeader>{t("team.role")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("team.modules")}</Table.ColumnHeader>
              <Table.ColumnHeader textAlign="end">
                {t("team.actions")}
              </Table.ColumnHeader>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {[...data.members, ...data.invitations].map((row) => {
              const email = "user" in row ? row.user.email : row.email;
              const owner = "user" in row && row.is_owner;
              const features = effectiveFeatures({
                account: account.features,
                role: row.role,
                membership: row.features.map((f) => f.key),
              });
              const canManage =
                !owner && (account.owner || row.role === "USER");
              return (
                <Table.Row key={row.id}>
                  <Table.Cell py="3" minW="155px" overflowWrap="anywhere">
                    {"user" in row ? (
                      <Text fontWeight="medium">{row.user.name}</Text>
                    ) : (
                      <StatusBadge status="warning" label={t("team.pending")} />
                    )}
                    <Text color="text.muted" fontSize="xs">
                      {email}
                    </Text>
                  </Table.Cell>
                  <Table.Cell>
                    <StatusBadge
                      hideDot
                      status={owner ? "info" : "neutral"}
                      label={t(owner ? "team.owner" : `team.${row.role}`)}
                    />
                  </Table.Cell>
                  <Table.Cell>
                    {row.role === "ADMIN" ? t("team.all") : features.length}
                  </Table.Cell>
                  <Table.Cell textAlign="end">
                    {canManage && (
                      <MenuRoot positioning={{ placement: "bottom-end" }}>
                        <MenuTrigger asChild>
                          <IconButton
                            size="sm"
                            variant="ghost"
                            disabled={action.isPending}
                            aria-label={t("team.actions") + " · " + email}
                          >
                            <FiMoreHorizontal />
                          </IconButton>
                        </MenuTrigger>
                        <MenuContent>
                          {"user" in row ? (
                            <>
                              <MenuItem
                                value="edit"
                                onClick={() => setEditor(row)}
                              >
                                {t("team.edit")}
                              </MenuItem>
                              {account.owner && (
                                <MenuItem
                                  value="transfer"
                                  onClick={() => {
                                    if (
                                      window.confirm(
                                        t("team.transfer") +
                                          " · " +
                                          email +
                                          "?",
                                      )
                                    )
                                      action.mutate({
                                        action: "TRANSFER",
                                        id: row.id,
                                      });
                                  }}
                                >
                                  {t("team.transfer")}
                                </MenuItem>
                              )}
                              <MenuItem
                                value="remove"
                                onClick={() => {
                                  if (
                                    window.confirm(
                                      t("team.remove") + " · " + email + "?",
                                    )
                                  )
                                    action.mutate({
                                      action: "REMOVE",
                                      id: row.id,
                                    });
                                }}
                              >
                                {t("team.remove")}
                              </MenuItem>
                            </>
                          ) : (
                            <>
                              <MenuItem
                                value="resend"
                                onClick={() =>
                                  action.mutate({
                                    email,
                                    role: row.role,
                                    features:
                                      row.role === "ADMIN" ? [] : features,
                                  })
                                }
                              >
                                {t("team.resend")}
                              </MenuItem>
                              <MenuItem
                                value="revoke"
                                onClick={() => action.mutate(row.id)}
                              >
                                {t("team.revoke")}
                              </MenuItem>
                            </>
                          )}
                        </MenuContent>
                      </MenuRoot>
                    )}
                  </Table.Cell>
                </Table.Row>
              );
            })}
          </Table.Body>
        </Table.Root>
      </Box>
      {list.hasNextPage && (
        <LoadMoreFooter
          failed={list.isFetchNextPageError}
          retryAt={retryDeadline(list)}
          isLoading={list.isFetching}
          onLoadMore={() => void list.fetchNextPage({ cancelRefetch: false })}
        />
      )}
      {editor && (
        <TeamAccessModal
          account={account}
          member={member}
          busy={action.isPending}
          close={() => setEditor(undefined)}
          submit={({ email, role, features }) =>
            action.mutate(
              member
                ? { action: "UPDATE", id: member.id, role, features }
                : { email, role, features },
              { onSuccess: () => setEditor(undefined) },
            )
          }
        />
      )}
    </Stack>
  );
}
