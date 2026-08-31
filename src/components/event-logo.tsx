type Props = {
  className?: string;
};

export function EventLogo({ className = "" }: Props) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/housewarming-party-logo.png"
      alt="Housewarming Party"
      className={`event-logo ${className}`.trim()}
    />
  );
}
