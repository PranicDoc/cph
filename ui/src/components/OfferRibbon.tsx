/**
 * The offer tag as a green ribbon across a card's top right corner. The parent must be `relative`.
 * The box sticks out past the card so the two dark squares read as the ribbon folding behind it.
 */
export function OfferRibbon({ text }: { text: string }) {
  return (
    <div
      data-testid="offer-ribbon"
      title={text}
      className="pointer-events-none absolute -right-[7px] -top-[7px] size-[108px] overflow-hidden before:absolute before:left-[13px] before:top-0 before:size-[7px] before:bg-[#0B4A22] before:content-[''] after:absolute after:bottom-[13px] after:right-0 after:size-[7px] after:bg-[#0B4A22] after:content-['']"
    >
      <span className="absolute -right-[34px] top-[26px] z-10 w-[152px] rotate-45 truncate bg-linear-to-b from-[#17833D] to-[#116B31] px-5 py-1.5 text-center text-[11px] font-extrabold uppercase leading-[13px] tracking-wide text-white shadow-md">
        {text}
      </span>
    </div>
  );
}
