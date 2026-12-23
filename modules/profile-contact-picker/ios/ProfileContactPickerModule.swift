import ContactsUI
import ExpoModulesCore

public class ProfileContactPickerModule: Module {
  private var picker: CNContactPickerViewController?
  private var delegate: ContactPickerDelegate?

  public func definition() -> ModuleDefinition {
    Name("ProfileContactPicker")

    AsyncFunction("pickContact") { (promise: Promise) in
      DispatchQueue.main.async {
        if self.picker != nil {
          promise.reject("E_CONTACT_PICKER", "Contacts are already open")
          return
        }
        guard let presenter = self.appContext?.utilities?.currentViewController() else {
          promise.reject("E_CONTACT_PICKER", "Could not open contacts")
          return
        }
        let picker = CNContactPickerViewController()
        let delegate = ContactPickerDelegate { [weak self] result in
          self?.picker = nil
          self?.delegate = nil
          promise.resolve(result)
        }
        picker.delegate = delegate
        picker.displayedPropertyKeys = [CNContactPhoneNumbersKey]
        picker.predicateForSelectionOfContact = NSPredicate(value: false)
        picker.predicateForSelectionOfProperty = NSPredicate(value: true)
        self.delegate = delegate
        self.picker = picker
        presenter.present(picker, animated: true)
      }
    }
  }
}

private final class ContactPickerDelegate: NSObject, CNContactPickerDelegate {
  private let resolve: ([String: String]?) -> Void

  init(resolve: @escaping ([String: String]?) -> Void) {
    self.resolve = resolve
  }

  public func contactPicker(_ picker: CNContactPickerViewController, didSelect contactProperty: CNContactProperty) {
    let contact = contactProperty.contact
    let name = CNContactFormatter.string(from: contact, style: .fullName)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
    let phone = (contactProperty.value as? CNPhoneNumber)?.stringValue.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
    resolve(name.isEmpty || phone.isEmpty ? nil : ["name": String(name.prefix(200)), "phone": String(phone.prefix(200))])
  }

  public func contactPickerDidCancel(_ picker: CNContactPickerViewController) {
    resolve(nil)
  }
}
