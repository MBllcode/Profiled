using System.Drawing;
using System.Windows.Forms;

namespace GameShell.Desktop.Tray;

internal sealed class SlateTrayRenderer() : ToolStripProfessionalRenderer(new SlateColors())
{
    protected override void OnRenderMenuItemBackground(ToolStripItemRenderEventArgs args)
    {
        if (!args.Item.Enabled || (!args.Item.Selected && !args.Item.Pressed))
        {
            return;
        }

        // The professional renderer can fall back to SystemColors.Highlight in the WPF host.
        var bounds = new Rectangle(Point.Empty, args.Item.Size);
        bounds.Inflate(-1, 0);
        if (bounds.Width <= 1 || bounds.Height <= 1)
        {
            return;
        }

        using var fill = new SolidBrush(args.Item.Pressed ? ColorTable.MenuItemPressedGradientBegin : ColorTable.MenuItemSelected);
        args.Graphics.FillRectangle(fill, bounds);
        using var outline = new Pen(ColorTable.MenuItemBorder);
        args.Graphics.DrawRectangle(outline, bounds.X, bounds.Y, bounds.Width - 1, bounds.Height - 1);
    }

    protected override void OnRenderItemText(ToolStripItemTextRenderEventArgs args)
    {
        args.TextColor = args.Item.Enabled ? Color.FromArgb(0xF3, 0xF6, 0xFA) : Color.FromArgb(0x8C, 0x9D, 0xB0);
        base.OnRenderItemText(args);
    }

    protected override void OnRenderArrow(ToolStripArrowRenderEventArgs args)
    {
        args.ArrowColor = Color.FromArgb(0xC0, 0xCD, 0xDC);
        base.OnRenderArrow(args);
    }

    private sealed class SlateColors : ProfessionalColorTable
    {
        private static readonly Color Surface = Color.FromArgb(0x16, 0x1D, 0x28);
        private static readonly Color Hover = Color.FromArgb(0x25, 0x32, 0x44);
        private static readonly Color Selected = Color.FromArgb(0x1D, 0x30, 0x4B);
        private static readonly Color Border = Color.FromArgb(0x2C, 0x39, 0x49);
        private static readonly Color Highlight = Color.FromArgb(0x60, 0xA5, 0xFA);

        public override Color ToolStripDropDownBackground => Surface;
        public override Color ImageMarginGradientBegin => Surface;
        public override Color ImageMarginGradientMiddle => Surface;
        public override Color ImageMarginGradientEnd => Surface;
        public override Color MenuBorder => Border;
        public override Color MenuItemBorder => Highlight;
        public override Color MenuItemSelected => Hover;
        public override Color MenuItemSelectedGradientBegin => Hover;
        public override Color MenuItemSelectedGradientEnd => Hover;
        public override Color MenuItemPressedGradientBegin => Selected;
        public override Color MenuItemPressedGradientMiddle => Selected;
        public override Color MenuItemPressedGradientEnd => Selected;
        public override Color CheckBackground => Highlight;
        public override Color CheckSelectedBackground => Highlight;
        public override Color SeparatorDark => Border;
        public override Color SeparatorLight => Surface;
    }
}
