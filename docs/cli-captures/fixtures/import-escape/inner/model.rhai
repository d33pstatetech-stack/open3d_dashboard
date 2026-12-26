import "../outer/evil" as e;
fn build() {
    box(1, 1, 1).named(e::MARK)
}
