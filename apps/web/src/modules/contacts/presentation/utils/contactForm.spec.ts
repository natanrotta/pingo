import { describe, expect, it } from "vitest";
import { AppError } from "@/core/errors/AppError";
import type { Contact } from "@/modules/contacts/domain/entities/Contact";
import {
  contactErrorOf,
  contactFormOf,
  emptyContactForm,
  toCreateInput,
  toUpdateInput,
  validateContactForm,
} from "./contactForm";

const CONTACT: Contact = {
  id: "c1",
  name: "Ana Souza",
  email: "ana@exemplo.com",
  phone: {
    e164: "+5548991023381",
    country: "BR",
    nationalNumber: "48991023381",
  },
  instagramUsername: null,
  avatarRef: "avatar-01",
  tags: [{ id: "t1", label: "VIP", color: "pink" }],
  source: "MANUAL",
  createdAt: "2026-11-01T12:00:00.000Z",
  updatedAt: "2026-11-02T12:00:00.000Z",
};

describe("contactForm", () => {
  it("uses the search as the matching field of a new contact", () => {
    expect(emptyContactForm(" Ana ").name).toBe("Ana");
    expect(emptyContactForm("ana@example.com")).toMatchObject({
      name: "",
      email: "ana@example.com",
    });
    expect(emptyContactForm("+55 48 99102-3381")).toMatchObject({
      name: "",
      country: "BR",
      phone: "(48) 99102-3381",
    });
  });

  it("fills the form of a saved contact, the Brazilian number masked", () => {
    expect(contactFormOf(CONTACT)).toEqual({
      name: "Ana Souza",
      email: "ana@exemplo.com",
      phone: "(48) 99102-3381",
      country: "BR",
      tagIds: ["t1"],
      avatarRef: "avatar-01",
    });
    expect(
      contactFormOf({
        ...CONTACT,
        email: null,
        phone: {
          e164: "+12125550123",
          country: "US",
          nationalNumber: "2125550123",
        },
      }),
    ).toMatchObject({ email: "", phone: "2125550123", country: "US" });
  });

  it("needs a name and an e-mail or a phone", () => {
    expect(validateContactForm(emptyContactForm())).toEqual({
      name: "form.errors.nameRequired",
      form: "form.errors.needsEmailOrPhone",
    });
    expect(
      validateContactForm({
        ...emptyContactForm(),
        name: "Ana",
        phone: "48 9",
      }),
    ).toEqual({});
    expect(
      validateContactForm({
        ...emptyContactForm(),
        name: "Ana",
        email: "ana@",
      }),
    ).toEqual({ email: "form.errors.emailInvalid" });
  });

  it("creates with only what was filled", () => {
    expect(
      toCreateInput({
        ...emptyContactForm(),
        name: " Ana ",
        phone: " (48) 99102-3381 ",
      }),
    ).toEqual({
      name: "Ana",
      phone: { number: "(48) 99102-3381", country: "BR" },
    });
    expect(
      toCreateInput({
        ...emptyContactForm(),
        name: "Ana",
        email: "ana@x.com",
        tagIds: ["t1"],
      }),
    ).toEqual({ name: "Ana", email: "ana@x.com", tagIds: ["t1"] });
  });

  it("updates only what changed, and clears an emptied field", () => {
    const initial = contactFormOf(CONTACT);
    expect(toUpdateInput(initial, initial)).toEqual({});
    expect(
      toUpdateInput(initial, { ...initial, avatarRef: "avatar-20" }),
    ).toEqual({ avatarRef: "avatar-20" });
    expect(
      toUpdateInput(initial, { ...initial, tagIds: [...initial.tagIds] }),
    ).toEqual({});
    expect(
      toUpdateInput(initial, {
        ...initial,
        email: "",
        country: "PT",
        tagIds: ["t2"],
      }),
    ).toEqual({
      email: null,
      phone: { number: "(48) 99102-3381", country: "PT" },
      tagIds: ["t2"],
    });
    expect(
      toUpdateInput(initial, { ...initial, phone: " ", name: "Bia" }),
    ).toEqual({ name: "Bia", phone: null });
  });

  it("does not touch an empty phone when only its country changes", () => {
    const noPhone = contactFormOf({ ...CONTACT, phone: null });
    expect(toUpdateInput(noPhone, { ...noPhone, country: "US" })).toEqual({});
    expect(
      toUpdateInput(noPhone, {
        ...noPhone,
        country: "US",
        phone: "212 555 0123",
      }),
    ).toEqual({ phone: { number: "212 555 0123", country: "US" } });
  });

  it("places the refusals of the API", () => {
    expect(
      contactErrorOf(new AppError("x", "CONTACT_EMAIL_TAKEN", 409)),
    ).toEqual({ field: "email", key: "form.errors.emailTaken" });
    expect(
      contactErrorOf(new AppError("x", "CONTACT_INVALID_PHONE", 422)),
    ).toEqual({ field: "phone", key: "form.errors.phoneInvalid" });
    expect(
      contactErrorOf(new AppError("x", "CONTACT_NEEDS_EMAIL_OR_PHONE", 422)),
    ).toEqual({ field: "form", key: "form.errors.needsEmailOrPhone" });
    expect(contactErrorOf(new AppError("x", "INTERNAL_ERROR", 500))).toBeNull();
    expect(contactErrorOf(new Error("x"))).toBeNull();
  });
});
