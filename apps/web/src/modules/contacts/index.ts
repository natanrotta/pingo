export { ContactsPage } from "@/modules/contacts/presentation/pages/ContactsPage";
export { ChatContact } from "@/modules/contacts/presentation/components/ChatContact";
export {
  useContactsList,
} from "@/modules/contacts/presentation/hooks/useContacts";
export { useTags } from "@/modules/contacts/presentation/hooks/useTags";
export type {
  Contact,
  ContactFilter,
  TagWithCount,
} from "@/modules/contacts/domain/entities/Contact";
export { TagsFilterMenu } from "@/modules/contacts/presentation/components/TagsFilterMenu";
export { LoadMoreFooter } from "@/modules/contacts/presentation/components/LoadMoreFooter";
