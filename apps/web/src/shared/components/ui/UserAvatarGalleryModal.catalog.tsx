import { defineCatalogEntry, editable } from "../catalog";
import { useState } from "react";
import { Button } from "@chakra-ui/react";
import { UserAvatar } from "./UserAvatar";
import { UserAvatarGalleryModal as BaseUserAvatarGalleryModal } from "./UserAvatarGalleryModal";

const UserAvatarGalleryModal = editable(
  BaseUserAvatarGalleryModal,
  { selectedRef: "text" },
  { bind: { selectedRef: "onSelect" } },
);

function Example() {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState("user-14");
  return (
    <>
      <UserAvatar name="Ana" avatarRef={selected} />
      <Button variant="outline" onClick={() => setOpen(true)}>
        Escolher avatar
      </Button>
      <UserAvatarGalleryModal
        isOpen={open}
        onClose={() => setOpen(false)}
        selectedRef={selected}
        onSelect={setSelected}
      />
    </>
  );
}

export const userAvatarGalleryModalCatalog = defineCatalogEntry({
  id: "user-avatar-gallery-modal",
  name: "Galeria do usuário",
  group: "overlays",
  components: ["UserAvatarGalleryModal"],
  description: "Escolhe uma ilustração para o usuário.",
  example: {
    name: "UserAvatarGalleryModal · props",
    render: () => <Example />,
  },
  variants: [],
  rules: { do: ["Marque o avatar atual ao abrir a galeria."] },
});
