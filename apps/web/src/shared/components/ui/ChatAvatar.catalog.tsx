import { useState } from "react";
import { Button, Flex, Stack } from "@chakra-ui/react";
import { AvatarGalleryModal } from "@/shared/components/ui/AvatarGalleryModal";
import { ChatAvatar } from "@/shared/components/ui/ChatAvatar";
import { UserAvatar } from "@/shared/components/ui/UserAvatar";
import { UserAvatarGalleryModal } from "@/shared/components/ui/UserAvatarGalleryModal";
import { Panel } from "@/shared/components/ui/Panel";
import { ChatListSkeleton } from "@/shared/components/skeletons/ChatListSkeleton";
import { StyleguideLabel } from "@/shared/components/catalog/StyleguideLabel";
import {
  editable,
  sample,
  type CatalogEntry,
} from "@/shared/components/catalog/entry";

/** Who a conversation is with: initials, a group, no name, both sizes, the
 *  channel's seal; and the list's skeleton. */
function ChatAvatars() {
  return (
    <Stack gap={3}>
      <StyleguideLabel>Avatar de conversa e esqueleto da lista</StyleguideLabel>
      <Flex gap={4} wrap="wrap" align="center">
        <ChatAvatar name="Ana Souza" channel="WHATSAPP" />
        <ChatAvatar
          name="Bruno Lima"
          channel="WHATSAPP_OFFICIAL"
          channelLabel="API oficial · Vendas"
        />
        <ChatAvatar name="loja.centro" channel="INSTAGRAM" />
        <ChatAvatar name="Família" isGroup channel="WHATSAPP" />
        <ChatAvatar name={null} channel="WHATSAPP_OFFICIAL" />
        <ChatAvatar name="Ana Souza" size="sm" />
        <ChatAvatar name="Família" isGroup size="sm" />
        <ChatAvatar name="Ana Souza" size="lg" channel="INSTAGRAM" />
        <ChatAvatar name="Ana Souza" avatarRef="avatar-09" channel="WHATSAPP" />
        <ChatAvatar
          name="Clara"
          avatarRef="avatar-14"
          size="lg"
          channel="WHATSAPP_OFFICIAL"
        />
        <ChatAvatar
          name="Família"
          isGroup
          groupSeed="grupo-familia"
          channel="WHATSAPP"
        />
        <ChatAvatar name="Vendas" isGroup groupSeed="grupo-vendas" size="lg" />
        <ChatAvatar name="Vendas" isGroup groupSeed="grupo-vendas" size="sm" />
      </Flex>
      <AvatarGalleryPreview />
      <Panel title="Carregando conversas">
        <ChatListSkeleton rows={3} />
      </Panel>
    </Stack>
  );
}

/** The gallery of a contact's illustrations, and the user's own avatars:
 *  another style, so a person never looks like a contact or an agent. */
function AvatarGalleryPreview() {
  const [open, setOpen] = useState<"contact" | "user" | null>(null);
  const [contactRef, setContactRef] = useState<string>("avatar-09");
  const [userRef, setUserRef] = useState<string>("user-14");
  const close = () => setOpen(null);
  return (
    <Flex gap={3} align="center" wrap="wrap">
      <ChatAvatar name="Ana Souza" avatarRef={contactRef} />
      <Button size="sm" variant="outline" onClick={() => setOpen("contact")}>
        Escolher avatar
      </Button>
      <AvatarGalleryModal
        isOpen={open === "contact"}
        onClose={close}
        selectedRef={contactRef}
        onSelect={setContactRef}
      />
      <UserAvatar avatarRef={userRef} size={36} />
      <UserAvatar avatarRef="user-03" size={24} />
      <UserAvatar size={36} />
      <Button size="sm" variant="outline" onClick={() => setOpen("user")}>
        Trocar avatar (usuário)
      </Button>
      <UserAvatarGalleryModal
        isOpen={open === "user"}
        onClose={close}
        selectedRef={userRef}
        onSelect={setUserRef}
      />
    </Flex>
  );
}

const Avatar = editable(ChatAvatar, {
  name: "text",
  size: ["sm", "md", "lg"],
  channel: ["WHATSAPP", "WHATSAPP_OFFICIAL", "INSTAGRAM"],
  isGroup: false,
});

export default {
  example: sample("ChatAvatar · props", () => (
    <Avatar name="Ana Souza" size="md" channel="WHATSAPP" />
  )),
  variants: [
    sample("Grupo", () => (
      <Avatar name="Equipe" isGroup groupSeed="Equipe" size="lg" />
    )),
    sample("Instagram", () => (
      <Avatar name="Bruno Lima" channel="INSTAGRAM" size="sm" />
    )),
  ],
  states: [sample("Sem nome", () => <Avatar name={null} />)],
  id: "avatars",
  title: "Avatares e galerias",
  group: "dados",
  components: [
    "ChatAvatar",
    "AvatarGalleryModal",
    "AvatarPicker",
    "UserAvatar",
    "UserAvatarGalleryModal",
    "ChatListSkeleton",
  ],
  description: "Fotos, iniciais, grupos e seleção de ilustrações.",
  rule: "Use o conjunto de imagens correspondente ao contato ou usuário. Selecionar a imagem atual apenas fecha a galeria.",
  order: 101,
  Preview: ChatAvatars,
} satisfies CatalogEntry;
