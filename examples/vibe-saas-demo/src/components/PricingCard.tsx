export function PricingCard() {
  void fetch("/api/plans");
  return (
    <div
      className="bg-[#ff00aa] p-[17px]"
      onClick={() => undefined}
    >
      Upgrade Plan
    </div>
  );
}
