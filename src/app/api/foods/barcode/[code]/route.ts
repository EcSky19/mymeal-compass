import { HttpError, route } from "@/lib/api";
import { lookupBarcode } from "@/lib/foods/external";

export const GET = route<{ code: string }>(async ({ params }) => {
  if (!/^\d{6,14}$/.test(params.code)) throw new HttpError(400, "Enter a barcode of 6 to 14 digits");
  const food = await lookupBarcode(params.code);
  if (!food) throw new HttpError(404, "We couldn't find that barcode in Open Food Facts. You can enter the values from the label instead.");
  return { food };
});
