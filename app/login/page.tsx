import { LoginForm } from "@/components/LoginForm";

export default function LoginPage() {
  return <LoginForm hint={process.env.NODE_ENV !== "production"} />;
}
