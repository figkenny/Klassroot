import { Avatar, AvatarFallback, AvatarImage } from "./Avatar";
import { initials } from "../helpers/initials";

// A person's profile picture, or their initials when they haven't uploaded one.
export const UserAvatar = ({
  name,
  url,
  className,
  fallbackClassName,
}: {
  name: string;
  url?: string | null;
  className?: string;
  fallbackClassName?: string;
}) => (
  <Avatar className={className}>
    {url && <AvatarImage src={url} alt={name} />}
    <AvatarFallback className={fallbackClassName}>{initials(name)}</AvatarFallback>
  </Avatar>
);