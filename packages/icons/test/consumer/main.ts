import { icon } from "@svjeez/icons";
import type { IconData, IconProps } from "@svjeez/icons";
import { circle } from "@svjeez/icons/lucide";
import { checkFilled, rocket } from "@svjeez/icons/tabler";

export const icons: ReadonlyArray<IconData> = [rocket, checkFilled, circle];

export const props: IconProps = { icon: rocket, color: "#000000", size: 48 };

export const node = icon(props);
