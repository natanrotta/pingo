import { defineCatalogEntry, editable } from "../catalog";
import { useState } from "react";
import { Button } from "@chakra-ui/react";
import { ChatAvatar } from "./ChatAvatar";
import { AvatarGalleryModal as BaseAvatarGalleryModal } from "./AvatarGalleryModal";

const AvatarGalleryModal = editable(
  BaseAvatarGalleryModal,
  { selectedRef: "text" },
  { bind: { selectedRef: "onSelect" } },
);

function Example() {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState("avatar-09");
  return (
    <>
      <ChatAvatar name="Ana" avatarRef={selected} />
      <Button variant="outline" onClick={() => setOpen(true)}>
        Escolher avatar
      </Button>
      <AvatarGalleryModal
        isOpen={open}
        onClose={() => setOpen(false)}
        selectedRef={selected}
        onSelect={setSelected}
      />
    </>
  );
}

export const avatarGalleryModalCatalog = defineCatalogEntry({
  id: "avatar-gallery-modal",
  name: "Galeria do contato",
  group: "overlays",
  components: ["AvatarGalleryModal"],
  description: "Escolhe uma ilustração para o contato.",
  example: { name: "AvatarGalleryModal · props", render: () => <Example /> },
  variants: [],
  rules: { do: ["Marque o avatar atual ao abrir a galeria."] },
});
