using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Dendera.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class SamplesByPlace : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Samples_Source_Key_At",
                table: "Samples");

            migrationBuilder.DropIndex(
                name: "IX_Samples_Source_Place_At",
                table: "Samples");

            migrationBuilder.CreateIndex(
                name: "IX_Samples_Source_Place_Key_At",
                table: "Samples",
                columns: new[] { "Source", "Place", "Key", "At" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Samples_Source_Place_Key_At",
                table: "Samples");

            migrationBuilder.CreateIndex(
                name: "IX_Samples_Source_Key_At",
                table: "Samples",
                columns: new[] { "Source", "Key", "At" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Samples_Source_Place_At",
                table: "Samples",
                columns: new[] { "Source", "Place", "At" });
        }
    }
}
