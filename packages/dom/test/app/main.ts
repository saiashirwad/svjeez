let count = 1;

const add = document.getElementById("add");
const list = document.getElementById("list");
if (!add || !list) {
  throw new Error("Missing fixture controls");
}
add.addEventListener("click", () => {
  const item = document.createElement("li");

  item.dataset.key = `item-${++count}`;
  item.textContent = `Task number ${count}`;
  list.append(item);
});
