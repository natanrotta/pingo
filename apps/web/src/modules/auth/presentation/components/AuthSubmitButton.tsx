import { Button } from "@chakra-ui/react";

interface AuthSubmitButtonProps {
  loading: boolean;
  loadingText: string;
  children: string;
}

export function AuthSubmitButton(props: AuthSubmitButtonProps) {
  return <Button type="submit" size="lg" mt={2} {...props} />;
}
