import { LoadMoreFooter } from "@/shared/components/ui/LoadMoreFooter";
import { retryDeadline } from "@/core/errors/AppError";
import { useTeam } from "../application/useTeam";
import { Button, Stack, Text, Input, Flex, Spinner } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import {
  FEATURE_CATALOG,
  normalizeSeatFeatures,
  type AccountSeatDTO,
} from "@pingo/shared-types";
export function TeamPanel({ account }: { account: AccountSeatDTO }) {
  const { t } = useTranslation("settings");
  const {
    editing,
    setEditing,
    email,
    setEmail,
    admin,
    setAdmin,
    features,
    setFeatures,
    data,
    list,
    action,
  } = useTeam(account);
  if (!data && list.isError)
    return (
      <Button onClick={() => void list.refetch()}>{t("team.retry")}</Button>
    );
  if (!data) return <Spinner />;
  return (
    <Stack gap="5">
      <Stack asChild gap="3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            action.mutate(
              editing
                ? {
                    action: "UPDATE",
                    id: editing,
                    role: admin ? "ADMIN" : "USER",
                    features,
                  }
                : { email, role: admin ? "ADMIN" : "USER", features },
            );
          }}
        >
          <Input
            readOnly={!!editing}
            type="email"
            required
            aria-label="E-mail"
            placeholder="E-mail"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          {account.owner && (
            <label>
              <input
                type="checkbox"
                checked={admin}
                onChange={(e) => setAdmin(e.target.checked)}
              />{" "}
              {t("team.ADMIN")}
            </label>
          )}
          {!admin && (
            <Flex wrap="wrap" gap="3">
              {account.features.map((key) => {
                const { parent } = FEATURE_CATALOG[key];
                return (
                  <label key={key}>
                    <input
                      type="checkbox"
                      disabled={!!parent && !features.includes(parent)}
                      checked={features.includes(key)}
                      onChange={(e) =>
                        setFeatures(
                          normalizeSeatFeatures(
                            e.target.checked
                              ? [...features, key]
                              : features.filter((x) => x !== key),
                          ),
                        )
                      }
                    />{" "}
                    {t(`features.${key}`)}
                  </label>
                );
              })}
            </Flex>
          )}
          <Button type="submit" loading={action.isPending}>
            {t(editing ? "team.save" : "team.invite")}
          </Button>
          {editing && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setEditing(undefined);
                setEmail("");
                setAdmin(false);
                setFeatures([]);
              }}
            >
              {t("team.cancel")}
            </Button>
          )}
        </form>
      </Stack>
      {data.invitations.map((i) => (
        <Flex key={i.id} gap="2" align="center" wrap="wrap">
          <Text flex="1">
            {i.email} · {t("team." + i.role)}
          </Text>
          {(account.owner || i.role === "USER") && (
            <>
              <Button
                variant="outline"
                disabled={action.isPending}
                onClick={() =>
                  action.mutate({
                    email: i.email,
                    role: i.role,
                    features: normalizeSeatFeatures(
                      i.features.map((f) => f.key),
                    ),
                  })
                }
              >
                {t("team.resend")}
              </Button>
              <Button
                variant="ghost"
                disabled={action.isPending}
                onClick={() => action.mutate(i.id)}
              >
                {t("team.revoke")}
              </Button>
            </>
          )}
        </Flex>
      ))}
      {data.members.map((m) => (
        <Flex key={m.id} gap="2" align="center" wrap="wrap">
          <Text flex="1">
            {m.user.name} · {m.user.email} · {t("team." + m.role)}{" "}
            {m.role === "USER" &&
              "(" +
                normalizeSeatFeatures(m.features.map((f) => f.key)).length +
                ")"}
          </Text>
          {!m.is_owner && (account.owner || m.role === "USER") && (
            <>
              <Button
                variant="outline"
                onClick={() => {
                  setEditing(m.id);
                  setEmail(m.user.email);
                  setAdmin(m.role === "ADMIN");
                  setFeatures(
                    normalizeSeatFeatures(m.features.map((f) => f.key)),
                  );
                }}
              >
                {t("team.edit")}
              </Button>
              <Button
                variant="ghost"
                disabled={action.isPending}
                onClick={() => {
                  if (
                    window.confirm(
                      t("team.remove") + " · " + m.user.email + "?",
                    )
                  )
                    action.mutate({ action: "REMOVE", id: m.id });
                }}
              >
                {t("team.remove")}
              </Button>
              {account.owner && (
                <Button
                  variant="ghost"
                  disabled={action.isPending}
                  onClick={() => {
                    if (
                      window.confirm(
                        t("team.transfer") + " · " + m.user.email + "?",
                      )
                    )
                      action.mutate({ action: "TRANSFER", id: m.id });
                  }}
                >
                  {t("team.transfer")}
                </Button>
              )}
            </>
          )}
        </Flex>
      ))}
      {list.hasNextPage && (
        <LoadMoreFooter
          failed={list.isFetchNextPageError}
          retryAt={retryDeadline(list)}
          isLoading={list.isFetching}
          onLoadMore={() => void list.fetchNextPage({ cancelRefetch: false })}
        />
      )}
    </Stack>
  );
}
